// Servidor + Supabase LOCAL, com um Stripe FALSO: nada sai para a internet.
// Os avisos (webhook) são assinados aqui com o mesmo algoritmo do SDK.
// Uso: npx tsx --test supabase/tests/pagamento.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import Stripe from 'stripe';
import { createMusicApiApp } from '../../server/src/api';
import { processBillingJobs, type StripeFactory } from '../../server/src/billingApi';
import { fakeStripe } from './stripeFalso';
import { buildChurch, key, ok, run, sql, url } from './apoio.mjs';

const SECRET = 'segredo-de-cobranca-somente-de-teste-local';
const WHSEC = 'whsec_teste_local';

test('assinar, receber avisos, cancelar ao apagar igreja e conta', async () => {
  Object.assign(process.env, {
    SUPABASE_URL: url,
    SUPABASE_PUBLISHABLE_KEY: key,
    FRONTEND_URL: 'https://app.example.com',
    STRIPE_SECRET_KEY: 'sk_test_falsa',
    STRIPE_WEBHOOK_SECRET: WHSEC,
    STRIPE_PRICE_UP_TO_25: 'price_25',
    STRIPE_PRICE_UNLIMITED: 'price_full',
    BILLING_SERVER_SECRET: SECRET,
  });
  sql(`select private.set_billing_secret('${SECRET}')`);
  sql('delete from private.billing_jobs');

  const fake = fakeStripe();
  const factory: StripeFactory = () => fake.stripe;
  const server = http.createServer(createMusicApiApp(undefined, undefined, factory));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = async (path: string, body: unknown, token?: string) => {
    const res = await fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as any };
  };
  const hook = async (type: string, object: unknown, secret = WHSEC) => {
    const payload = JSON.stringify({ id: `evt_${Math.random()}`, object: 'event', type, data: { object } });
    const header = new Stripe('sk_test_x').webhooks.generateTestHeaderString({ payload, secret });
    const res = await fetch(`${base}/billing/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Stripe-Signature': header },
      body: payload,
    });
    return res.status;
  };
  const account = (org: string) =>
    sql(`select coalesce(status, '-') || '|' || coalesce(plan, '-') || '|' || (trial_used_at is not null)
      from private.billing_accounts where organization_id = '${org}'`);

  try {
    const church = await buildChurch('pag');
    const { admin, lider } = church.who;
    const body = { organizationId: church.id, plan: 'up_to_25' };

    assert.equal((await post('/billing/checkout', body)).status, 401);
    assert.equal((await post('/billing/checkout', body, lider.token)).status, 403);
    assert.equal((await post('/billing/portal', body, admin.token)).body.error, 'no_subscription');

    // Dois cliques: um cliente só e uma tela de pagamento aberta.
    const [one, two] = await Promise.all([1, 2].map(() => post('/billing/checkout', body, admin.token)));
    assert.deepEqual([one.status, two.status], [200, 200]);
    assert.equal(fake.customers.size, 1);
    assert.equal(fake.sessions.filter((s) => s.status === 'open').length, 1);
    const session = fake.sessions.at(-1)!;
    assert.equal(session.params.subscription_data!.trial_period_days, 14);
    assert.equal(session.params.line_items![0].price, 'price_25');

    const sub = fake.subscribe(session, { status: 'trialing' });
    assert.equal(await hook('checkout.session.completed', { id: session.id, subscription: sub.id }, 'whsec_errado'), 400);
    assert.equal(account(church.id), '-|-|false');
    assert.equal(await hook('checkout.session.completed', { id: session.id, subscription: sub.id }), 200);
    assert.equal(account(church.id), 'trialing|up_to_25|true');
    assert.equal((await post('/billing/checkout', body, admin.token)).body.error, 'already_subscribed');
    assert.match((await post('/billing/portal', body, admin.token)).body.url, /^https:\/\/portal\./);

    // Aviso repetido ou fora de ordem: vale o que o Stripe diz agora.
    sub.status = 'active';
    sub.items.data[0].price.id = 'price_full';
    assert.equal(await hook('customer.subscription.updated', { id: sub.id, status: 'active' }), 200);
    assert.equal(await hook('customer.subscription.created', { id: sub.id, status: 'trialing' }), 200);
    assert.equal(account(church.id), 'active|unlimited|true');

    // Cancelada: volta ao grátis, não ressuscita, e o teste grátis não se repete.
    sub.status = 'canceled';
    assert.equal(await hook('customer.subscription.deleted', { id: sub.id }), 200);
    sub.status = 'active';
    assert.equal(await hook('invoice.paid', { parent: { subscription_details: { subscription: sub.id } } }), 200);
    assert.equal(account(church.id), 'canceled|unlimited|true');
    sub.status = 'canceled';
    const again = await post('/billing/checkout', body, admin.token);
    assert.equal(again.body.trial, false);
    assert.equal(fake.sessions.at(-1)!.params.subscription_data!.trial_period_days, undefined);

    // Segunda assinatura com outra valendo: a nova é cancelada.
    const second = fake.subscribe(fake.sessions.at(-1)!, { status: 'active' });
    assert.equal(await hook('customer.subscription.created', { id: second.id }), 200);
    const extra = fake.subscribe(fake.sessions.at(-1)!, { status: 'active' });
    assert.equal(await hook('customer.subscription.created', { id: extra.id }), 200);
    assert.deepEqual([second.status, extra.status], ['active', 'canceled']);

    // Aviso de cancelamento perdido: a assinatura nova vale mesmo assim.
    second.status = 'canceled';
    const renewed = fake.subscribe(fake.sessions.at(-1)!, { status: 'active' });
    assert.equal(await hook('customer.subscription.created', { id: renewed.id }), 200);
    assert.equal(renewed.status, 'active');
    second.status = 'active';
    renewed.status = 'canceled';
    assert.equal(await hook('customer.subscription.deleted', { id: renewed.id }), 200);
    assert.equal(await hook('customer.subscription.updated', { id: second.id }), 200);

    // Assinatura de outro sistema na mesma conta do Stripe: não é tocada.
    const other = fake.subscribe(fake.sessions.at(-1)!, { status: 'active' });
    other.metadata = {};
    assert.equal(await hook('customer.subscription.updated', { id: other.id }), 200);
    assert.equal(other.status, 'active');
    other.status = 'canceled';

    // Quem paga exclui a conta (há outro administrador): não renova.
    ok(await admin.rpc('set_member_role', { p_member_id: (lider as { memberId?: string }).memberId, p_role: 'ADMIN' }));
    sql(`delete from auth.users where id = '${admin.userId}'`);
    await processBillingJobs(factory);
    assert.equal(second.cancel_at_period_end, true);
    assert.equal(fake.customers.get(second.customer)!.email, '');
    assert.equal(sql(`select cancel_at is not null from private.billing_accounts where organization_id = '${church.id}'`), 't');

    // Igreja apagada: cancela na hora. Se o Stripe falhar, fica na fila.
    ok(await lider.rpc('delete_organization', { p_organization_id: church.id, p_confirm_name: `Igreja pag ${run}` }));
    fake.failing = true;
    await processBillingJobs(factory);
    assert.equal(sql('select count(*) from private.billing_jobs'), '1');
    assert.equal(second.status, 'active');
    fake.failing = false;
    assert.equal((await post('/billing/sync', {})).status, 202);
    await processBillingJobs(factory);
    assert.equal(second.status, 'canceled');
    assert.equal(sql('select count(*) from private.billing_jobs'), '0');

    // Aviso de uma igreja que já não existe (pagamento concluído depois de apagada).
    const late = fake.subscribe(fake.sessions.at(-1)!, { status: 'active' });
    assert.equal(await hook('customer.subscription.created', { id: late.id }), 200);
    assert.equal(late.status, 'canceled');
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
