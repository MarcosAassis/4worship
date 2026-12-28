// Assinaturas pelo Stripe. A situação fica no Supabase e só este servidor grava (com um segredo
// próprio, sem service_role). Sem as variáveis STRIPE_*, tudo aqui fica desligado.
import express, { Request, Response, Router } from 'express';
import Stripe from 'stripe';
import { fail, session } from './authApi';
import { clientIp, consumeRateLimit } from './rateLimit';
import { billingConfig, PERIOD_IDS, planOfPrice, type BillingConfig, type Period } from './services/billing';
import { portalConfiguration, verifiedOffer } from './services/stripeSetup';
import { supabaseFetch } from './services/supabaseUser';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRIAL_DAYS = 14;
const APP = '4worship';
/** Assinaturas que ainda cobram ou podem voltar a cobrar. */
const ALIVE = ['trialing', 'active', 'past_due', 'unpaid', 'paused'];
const DEAD = ['canceled', 'incomplete_expired'];
const EVENTS = /^(checkout\.session\.completed|customer\.subscription\.\w+|invoice\.(created|paid|payment_failed))$/;

export type StripeFactory = (config: BillingConfig) => Stripe;
export const defaultStripe: StripeFactory = (config) => new Stripe(config.secretKey, { timeout: 10_000 });

interface CheckoutContext {
  name: string;
  email: string;
  people: number;
  customer_id: string | null;
  customers: { id: string; admin: boolean }[];
  is_payer: boolean;
  subscribed_by_other: boolean;
  paid_until: number | null;
  trial_used: boolean;
}

/** Um pedido por vez para a mesma chave (o servidor tem uma instância só). */
const queues = new Map<string, Promise<unknown>>();
function serialize<T>(key: string, work: () => Promise<T>): Promise<T> {
  const next = (queues.get(key) ?? Promise.resolve()).then(work, work);
  const settled = next.catch(() => {});
  queues.set(key, settled);
  void settled.then(() => queues.get(key) === settled && queues.delete(key));
  return next;
}

async function rpc<T>(config: BillingConfig, token: string | null, name: string, args: object = {}): Promise<T> {
  const response = await supabaseFetch<T>(config.supabase, token, `/rest/v1/rpc/${name}`, {
    method: 'POST',
    body: { p_secret: config.serverSecret, ...args },
  });
  if (!response.ok) {
    const message = (response.data as { message?: string } | null)?.message;
    throw Object.assign(new Error(`${name}: ${message ?? response.status}`), {
      forbidden: message === 'not_allowed',
    });
  }
  return response.data;
}

const isMissing = (error: unknown) => (error as { code?: string } | null)?.code === 'resource_missing';
const idOf = (value: unknown): string | null =>
  typeof value === 'string' ? value : ((value as { id?: string } | null)?.id ?? null);

/** Só mexe no que este app, com este banco, criou: a conta do Stripe pode ter outras coisas. */
const isOurs = (config: BillingConfig, metadata: Stripe.Metadata | null) =>
  metadata?.app === APP && metadata.project === config.project && UUID.test(metadata.organization_id ?? '');

/** Lê a assinatura no Stripe e grava o que vale agora: a ordem dos avisos não importa. */
function syncSubscription(config: BillingConfig, stripe: Stripe, id: string): Promise<string> {
  return serialize(`sub:${id}`, async () => {
    const observedAt = Date.now();
    let sub: Stripe.Subscription;
    try {
      sub = await stripe.subscriptions.retrieve(id);
    } catch (error) {
      if (isMissing(error)) return 'missing';
      throw error;
    }
    if (!isOurs(config, sub.metadata)) return 'ignored';

    const item = sub.items.data[0];
    const priced = planOfPrice(config.prices, item?.price.id);
    if (!priced) console.error('[billing] preço desconhecido na assinatura', sub.id);
    const periodEnd = item?.current_period_end ?? null;
    const apply = () => rpc<string>(config, null, 'billing_apply', {
      p_organization_id: sub.metadata.organization_id,
      p_data: {
        subscription_id: sub.id,
        customer_id: idOf(sub.customer),
        status: sub.status,
        plan: priced?.plan ?? null,
        period: priced?.period ?? null,
        current_period_end: periodEnd,
        cancel_at: sub.cancel_at ?? (sub.cancel_at_period_end ? periodEnd : null),
        trial_end: sub.trial_end,
        payer_user_id: UUID.test(sub.metadata.user_id ?? '') ? sub.metadata.user_id : null,
        observed_at: observedAt,
      },
    });
    let result = await apply();
    if (result === 'duplicate') {
      // O banco pode estar atrasado (aviso perdido): só é duplicada se a outra ainda vale no Stripe.
      const others = (await listSubscriptions(stripe, idOf(sub.customer)!)).filter((other) => other.id !== sub.id);
      if (!others.some((other) => ALIVE.includes(other.status) && !isEnding(other))) {
        for (const other of others) await syncSubscription(config, stripe, other.id);
        result = await apply();
      }
    }
    if (result === 'not_admin') {
      await undoSubscription(stripe, sub);
    } else if ((result === 'orphan' || result === 'duplicate') && !DEAD.includes(sub.status)) {
      console.error(`[billing] assinatura ${sub.id} cancelada (${result}). Confira se há valor a devolver.`);
      await stripe.subscriptions.cancel(sub.id);
      if (result === 'orphan') await stripe.customers.update(idOf(sub.customer)!, { email: '' });
    }
    return result;
  });
}

const isEnding = (sub: Stripe.Subscription) => Boolean(sub.cancel_at || sub.cancel_at_period_end);

/** Faz todos os passos, mesmo que um falhe; o primeiro erro aparece no fim. */
async function everyStep(steps: (() => Promise<unknown>)[]) {
  let failure: unknown;
  for (const step of steps) {
    try {
      await step();
    } catch (error) {
      // Cliente de outro modo (teste/real) ou já apagado: não há o que desfazer.
      if (!isMissing(error)) failure ??= error;
    }
  }
  if (failure) throw failure;
}

async function removeCards(stripe: Stripe, customer: string) {
  const cards = await stripe.customers.listPaymentMethods(customer, { limit: 100 });
  await everyStep(cards.data.map((card) => () => stripe.paymentMethods.detach(card.id)));
}

/** Assinatura com mudança agendada (portal) só aceita alteração depois de solta. */
async function releaseSchedule(stripe: Stripe, sub: Stripe.Subscription) {
  const schedule = idOf(sub.schedule);
  if (schedule) await stripe.subscriptionSchedules.release(schedule);
}

const REFUND_WINDOW_S = 7 * 86400;

/**
 * Concluída por quem já não é administrador: cancela na hora e devolve o que foi cobrado.
 * Só assinatura recente, para um aviso antigo não devolver meses pagos.
 */
async function undoSubscription(stripe: Stripe, sub: Stripe.Subscription) {
  const customer = idOf(sub.customer)!;
  const recent = sub.created > Date.now() / 1000 - REFUND_WINDOW_S;
  await everyStep([
    () => removeCards(stripe, customer),
    async () => {
      if (DEAD.includes(sub.status)) return;
      await releaseSchedule(stripe, sub);
      await stripe.subscriptions.cancel(sub.id);
      console.error(`[billing] assinatura ${sub.id} cancelada: quem assinou não é administrador.`);
    },
    async () => {
      if (!recent) {
        console.error(`[billing] ESTORNO: confira à mão a assinatura ${sub.id}.`);
        return;
      }
      try {
        await refund(stripe, sub.id);
      } catch (error) {
        console.error(`[billing] ESTORNO PENDENTE da assinatura ${sub.id}:`, (error as Error).message);
        throw error; // o Stripe manda o aviso de novo
      }
    },
  ]);
}

async function refund(stripe: Stripe, subscription: string) {
  const invoices = await stripe.invoices.list({ subscription, status: 'paid', limit: 10 });
  for (const invoice of invoices.data) {
    if (!invoice.amount_paid) continue;
    const payments = await stripe.invoicePayments.list({ invoice: invoice.id!, status: 'paid', limit: 10 });
    for (const { payment } of payments.data) {
      const intent = idOf(payment.payment_intent);
      const charge = idOf(payment.charge);
      if (!intent && !charge) throw new Error(`fatura ${invoice.id} paga por um meio sem estorno automático`);
      try {
        await stripe.refunds.create(intent ? { payment_intent: intent } : { charge: charge! });
        console.error(`[billing] estornada a fatura ${invoice.id}.`);
      } catch (error) {
        if ((error as { code?: string }).code !== 'charge_already_refunded') throw error;
      }
    }
  }
}

async function expireOpenCheckouts(stripe: Stripe, customer: string) {
  const open = await stripe.checkout.sessions.list({ customer, status: 'open', limit: 20 });
  for (const item of open.data) await stripe.checkout.sessions.expire(item.id);
}

const listSubscriptions = async (stripe: Stripe, customer: string) =>
  (await stripe.subscriptions.list({ customer, status: 'all', limit: 20 })).data;

interface Job {
  id: number;
  action: 'church_deleted' | 'payer_left';
  customer_id: string;
  subscription_id: string | null;
}

/** Desfaz no Stripe o que o banco deixou na fila. O que falhar fica para a próxima vez. */
export function processBillingJobs(makeStripe: StripeFactory = defaultStripe): Promise<void> {
  const config = billingConfig();
  if (!config) return Promise.resolve();
  return serialize('jobs', async () => {
    const stripe = makeStripe(config);
    for (let after = 0; ; ) {
      const jobs = await rpc<Job[]>(config, null, 'billing_jobs_pending', { p_after: after });
      if (!jobs.length) return;
      for (const job of jobs) {
        after = job.id;
        try {
          await runJob(config, stripe, job);
          await rpc(config, null, 'billing_job_done', { p_id: job.id });
        } catch (error) {
          console.error('[billing] cancelamento pendente', job.id, (error as Error).message);
        }
      }
    }
  });
}

/** O cartão sai primeiro: mesmo que o resto falhe, nada novo é cobrado. */
function runJob(config: BillingConfig, stripe: Stripe, job: Job) {
  const customer = job.customer_id;
  const cancel = async (id: string) => {
    const sub = await stripe.subscriptions.retrieve(id);
    if (DEAD.includes(sub.status)) return;
    await releaseSchedule(stripe, sub);
    if (job.action === 'church_deleted') {
      await stripe.subscriptions.cancel(sub.id);
    } else {
      await stripe.subscriptions.update(sub.id, { cancel_at_period_end: true });
      await syncSubscription(config, stripe, sub.id);
    }
  };
  return everyStep([
    () => removeCards(stripe, customer),
    () => expireOpenCheckouts(stripe, customer),
    async () => {
      const ids =
        job.action === 'church_deleted'
          ? (await listSubscriptions(stripe, customer)).map((sub) => sub.id)
          : job.subscription_id
            ? [job.subscription_id]
            : [];
      await everyStep(ids.map((id) => () => cancel(id)));
    },
    // O e-mail era de quem pagou.
    () => stripe.customers.update(customer, { email: '' }),
  ]);
}

const sweep = (makeStripe: StripeFactory) =>
  processBillingJobs(makeStripe).catch((error) => console.error('[billing]', (error as Error).message));

/** Na subida do servidor e de hora em hora. */
export function startBillingSweep(): void {
  void sweep(defaultStripe);
  setInterval(() => void sweep(defaultStripe), 60 * 60 * 1000).unref();
}

export function createBillingRouter(makeStripe: StripeFactory = defaultStripe): Router {
  const router = Router();

  function enabled(res: Response): BillingConfig | null {
    const config = billingConfig();
    if (!config) fail(res, 503, 'billing_disabled', 'O pagamento está desativado neste servidor.');
    return config;
  }

  // Precisa do corpo como chegou para conferir a assinatura: vem antes do leitor de JSON.
  router.post('/billing/webhook', express.raw({ type: () => true, limit: '1mb' }), async (req, res, next) => {
    const config = enabled(res);
    if (!config) return;
    const stripe = makeStripe(config);
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'] ?? '', config.webhookSecret);
    } catch {
      return fail(res, 400, 'invalid_signature', 'Assinatura inválida.');
    }
    try {
      if (EVENTS.test(event.type)) {
        const object = event.data.object as any;
        const id = event.type.startsWith('customer.subscription.')
          ? idOf(object)
          : idOf(object.subscription ?? object.parent?.subscription_details?.subscription);
        if (id) await syncSubscription(config, stripe, id);
      }
      res.json({ received: true });
      void sweep(makeStripe);
    } catch (error) {
      // 500: o Stripe tenta de novo mais tarde.
      next(error);
    }
  });

  /** Login de um administrador da igreja. */
  async function admin(req: Request, res: Response) {
    const config = enabled(res);
    if (!config) return null;
    const who = await session(req, res);
    if (!who) return null;
    const organizationId: unknown = req.body?.organizationId;
    if (typeof organizationId !== 'string' || !UUID.test(organizationId)) {
      fail(res, 400, 'invalid_request', 'Requisição inválida.');
      return null;
    }
    if (!consumeRateLimit(`billing:${who.userId}`, 20)) {
      fail(res, 429, 'rate_limited', 'Muitos pedidos. Aguarde alguns minutos.');
      return null;
    }
    try {
      const load = () =>
        rpc<CheckoutContext>(config, who.token, 'billing_checkout_context', { p_organization_id: organizationId });
      return { config, who, organizationId: organizationId.toLowerCase(), context: await load(), load };
    } catch (error) {
      if (!(error as { forbidden?: boolean }).forbidden) throw error;
      fail(res, 403, 'not_allowed', 'Só o administrador da igreja cuida da assinatura.');
      return null;
    }
  }

  const json = express.json({ limit: '10kb' });

  router.post('/billing/checkout', json, async (req, res, next) => {
    try {
      const found = await admin(req, res);
      if (!found) return;
      const { config, who, organizationId, load } = found;
      const plan: unknown = req.body?.plan;
      // Sem período: telas antigas, que só conheciam o mensal.
      const period = (req.body?.period ?? 'monthly') as Period;
      if ((plan !== 'up_to_25' && plan !== 'unlimited') || !PERIOD_IDS.includes(period)) {
        return fail(res, 400, 'invalid_request', 'Requisição inválida.');
      }
      const stripe = makeStripe(config);
      // Só vende o que o Stripe vai cobrar como o anunciado.
      const price = (await verifiedOffer(config, stripe)).prices[plan][period];
      if (!price) return fail(res, 409, 'period_unavailable', 'Este período não está disponível.');
      await serialize(`org:${organizationId}`, async () => {
        // Lê de novo: o pedido anterior pode ter acabado de criar o cliente.
        const context = await load();
        if (plan === 'up_to_25' && context.people > 25) {
          return fail(res, 409, 'too_many_people', 'A equipe tem mais de 25 pessoas. Escolha o plano ilimitado.');
        }
        const metadata = { app: APP, project: config.project, organization_id: organizationId, user_id: who.userId };
        if (context.subscribed_by_other) {
          return fail(res, 409, 'already_subscribed', 'Outro administrador já paga a assinatura desta igreja.');
        }
        let customer = context.customer_id;
        let replaced: string | null = null;
        let hadTrial = false;
        // O Stripe pode saber de uma assinatura que o banco ainda não recebeu.
        for (const known of context.customers) {
          let subscriptions: Stripe.Subscription[];
          try {
            subscriptions = await listSubscriptions(stripe, known.id);
          } catch (error) {
            if (!isMissing(error)) throw error;
            if (known.id === customer) [replaced, customer] = [customer, null];
            continue;
          }
          hadTrial ||= subscriptions.some((sub) => sub.trial_end);
          // A que já não renova só barra quem ainda é o pagador dela (usa o portal).
          const current =
            known.admin &&
            subscriptions.find(
              (sub) =>
                ALIVE.includes(sub.status) &&
                (!isEnding(sub) || (context.is_payer && known.id === context.customer_id)),
            );
          if (current) {
            await syncSubscription(config, stripe, current.id);
            return fail(res, 409, 'already_subscribed', 'A igreja já tem uma assinatura.');
          }
          // Uma tela de pagamento aberta por vez: evita assinar duas vezes.
          await expireOpenCheckouts(stripe, known.id);
        }
        if (!customer) {
          customer = (await stripe.customers.create({ name: context.name, email: context.email, metadata })).id;
          await rpc(config, who.token, 'billing_set_customer', {
            p_organization_id: organizationId,
            p_customer_id: customer,
            p_replaced: replaced,
          });
        } else {
          await stripe.customers.update(customer, { email: context.email });
        }
        const trial = !replaced && !context.trial_used && !hadTrial;
        // O que o administrador anterior já pagou não é cobrado de novo: a primeira
        // cobrança fica para o fim daquele período (o Stripe pede 48 h de antecedência).
        const startsAt =
          !replaced && context.paid_until && context.paid_until > Date.now() / 1000 + 49 * 3600
            ? context.paid_until
            : null;
        const checkout = await stripe.checkout.sessions.create({
          mode: 'subscription',
          customer,
          client_reference_id: organizationId,
          line_items: [{ price, quantity: 1 }],
          metadata,
          subscription_data: {
            metadata,
            ...(startsAt ? { trial_end: startsAt } : trial && { trial_period_days: TRIAL_DAYS }),
          },
          locale: 'pt-BR',
          success_url: `${config.siteUrl}/?billing=success`,
          cancel_url: `${config.siteUrl}/?billing=cancel`,
        });
        res.json({ success: true, url: checkout.url, trial, firstChargeAt: startsAt });
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/billing/portal', json, async (req, res, next) => {
    try {
      const found = await admin(req, res);
      if (!found) return;
      const none = () => fail(res, 409, 'no_subscription', 'Esta igreja ainda não assinou um plano.');
      if (found.context.subscribed_by_other) {
        return fail(res, 403, 'not_payer', 'Só quem paga a assinatura pode gerenciá-la.');
      }
      // O portal mostra o cartão: só o do próprio administrador que paga.
      if (!found.context.is_payer || !found.context.customer_id) return none();
      try {
        const stripe = makeStripe(found.config);
        const portal = await stripe.billingPortal.sessions.create({
          configuration: await portalConfiguration(found.config, stripe),
          customer: found.context.customer_id,
          return_url: `${found.config.siteUrl}/?billing=portal`,
          locale: 'pt-BR',
        });
        res.json({ success: true, url: portal.url });
      } catch (error) {
        if (!isMissing(error)) throw error;
        none();
      }
    } catch (error) {
      next(error);
    }
  });

  // Chamado pelo app depois de apagar a igreja ou a conta, para cancelar na hora.
  router.post('/billing/sync', (req, res) => {
    if (!enabled(res)) return;
    if (!consumeRateLimit(`billing-sync:${clientIp(req)}`, 10)) {
      return fail(res, 429, 'rate_limited', 'Muitos pedidos. Aguarde alguns minutos.');
    }
    res.status(202).json({ success: true });
    void sweep(makeStripe);
  });

  return router;
}
