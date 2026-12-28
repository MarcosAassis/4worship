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

type Person = { memberId?: string };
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
    STRIPE_PRICE_UP_TO_25_YEARLY: 'price_25_ano',
    STRIPE_PRICE_UNLIMITED_QUARTERLY: 'price_full_tri',
    STRIPE_PRICE_UNLIMITED_SEMIANNUAL: 'price_errado',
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
  const period = (org: string) =>
    sql(`select coalesce(period, '-') from private.billing_accounts where organization_id = '${org}'`);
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

    // Período inválido ou sem preço configurado.
    assert.equal((await post('/billing/checkout', { ...body, period: 'weekly' }, admin.token)).status, 400);
    const none = await post('/billing/checkout', { ...body, period: 'semiannual' }, admin.token);
    assert.equal(none.body.error, 'period_unavailable');
    const wrong = await post('/billing/checkout', { ...body, plan: 'unlimited', period: 'semiannual' }, admin.token);
    assert.equal(wrong.body.error, 'period_unavailable');
    assert.equal(fake.sessions.length, 0);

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
    assert.equal(account(church.id), '');
    assert.equal(await hook('checkout.session.completed', { id: session.id, subscription: sub.id }), 200);
    assert.equal(account(church.id), 'trialing|up_to_25|true');
    assert.equal(period(church.id), 'monthly');
    // Troca pelo portal: o aviso traz o preço novo. Preço desconhecido não apaga o que havia.
    sub.items.data[0].price.id = 'price_25_ano';
    assert.equal(await hook('customer.subscription.updated', { id: sub.id }), 200);
    assert.equal(period(church.id), 'yearly');
    assert.equal(ok(await admin.rpc('billing_status', { p_organization_id: church.id })).subscription.period, 'yearly');
    sub.items.data[0].price.id = 'price_de_fora';
    assert.equal(await hook('customer.subscription.updated', { id: sub.id }), 200);
    assert.deepEqual([account(church.id), period(church.id)], ['trialing|up_to_25|true', 'yearly']);
    assert.equal((await post('/billing/checkout', body, admin.token)).body.error, 'already_subscribed');
    assert.match((await post('/billing/portal', body, admin.token)).body.url, /^https:\/\/portal\./);
    // Portal com regras próprias: o teste continua e a redução fica para o fim do período.
    assert.equal((await post('/billing/portal', body, admin.token)).status, 200);
    assert.equal(fake.configurations.length, 1);
    const [rules] = fake.configurations;
    assert.equal(fake.portals.at(-1).configuration, rules.id);
    const change = rules.features.subscription_update;
    assert.equal(change.trial_update_behavior, 'continue_trial');
    assert.equal(change.proration_behavior, 'always_invoice');
    assert.equal(change.schedule_at_period_end.conditions.length, 2);
    assert.deepEqual(change.products.flatMap((p: any) => p.prices).sort(), ['price_25', 'price_25_ano', 'price_full', 'price_full_tri']);

    // Aviso repetido ou fora de ordem: vale o que o Stripe diz agora.
    sub.status = 'active';
    sub.items.data[0].price.id = 'price_full';
    assert.equal(await hook('customer.subscription.updated', { id: sub.id, status: 'active' }), 200);
    assert.equal(await hook('customer.subscription.created', { id: sub.id, status: 'trialing' }), 200);
    assert.equal(account(church.id), 'active|unlimited|true');
    assert.equal(period(church.id), 'monthly');

    // Cancelada: volta ao grátis, não ressuscita, e o teste grátis não se repete.
    sub.status = 'canceled';
    assert.equal(await hook('customer.subscription.deleted', { id: sub.id }), 200);
    sub.status = 'active';
    assert.equal(await hook('invoice.paid', { parent: { subscription_details: { subscription: sub.id } } }), 200);
    assert.equal(account(church.id), 'canceled|unlimited|true');
    sub.status = 'canceled';
    const again = await post('/billing/checkout', { ...body, plan: 'unlimited', period: 'quarterly' }, admin.token);
    assert.equal(again.body.trial, false);
    assert.equal(fake.sessions.at(-1)!.params.line_items![0].price, 'price_full_tri');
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

    // Só quem paga abre o portal; outro administrador não assina por cima.
    const mine = { p_organization_id: church.id };
    ok(await admin.rpc('set_member_role', { p_member_id: (lider as Person).memberId, p_role: 'ADMIN' }));
    assert.equal((await post('/billing/portal', body, lider.token)).body.error, 'not_payer');
    assert.equal((await post('/billing/checkout', body, lider.token)).body.error, 'already_subscribed');
    assert.equal(ok(await lider.rpc('billing_status', mine)).is_payer, false);

    // Quem paga é rebaixado: não renova, o cartão sai e o plano vale até o fim do período.
    const oldCustomer = second.customer;
    second.items.data[0].price.id = 'price_full';
    assert.equal(await hook('customer.subscription.updated', { id: second.id }), 200);
    ok(await lider.rpc('set_member_role', { p_member_id: (admin as Person).memberId, p_role: 'MUSICIAN' }));
    fake.failing = true;
    await processBillingJobs(factory);
    assert.equal(sql('select count(*) from private.billing_jobs'), '1');
    fake.failing = false;
    second.schedule = 'sub_sched_1';
    fake.failingCancel = true;
    await processBillingJobs(factory);
    assert.equal([...fake.cards.values()].includes(oldCustomer), false);
    assert.equal(sql('select count(*) from private.billing_jobs'), '1');
    fake.failingCancel = false;
    // Muitos pendentes que sempre falham não seguram o que vem depois.
    sql(`insert into private.billing_jobs (action, customer_id, subscription_id)
      select 'payer_left', 'cus_x', 'sub_quebrada' from generate_series(1, 60)`);
    fake.subs.set('sub_quebrada', { schedule: null, status: 'active' });
    sql(`update private.billing_jobs set id = default where subscription_id = '${second.id}'`);
    await processBillingJobs(factory);
    sql("delete from private.billing_jobs where subscription_id = 'sub_quebrada'");
    fake.subs.delete('sub_quebrada');
    assert.equal(second.schedule, null);
    assert.equal(second.cancel_at_period_end, true);
    assert.equal(second.status, 'active');
    assert.equal([...fake.cards.values()].includes(oldCustomer), false);
    assert.equal(fake.customers.get(oldCustomer)!.email, '');
    const left = ok(await lider.rpc('billing_status', mine));
    assert.deepEqual([left.payer_left, left.plan, left.subscription.cancel_at !== null], [true, 'unlimited', true]);
    assert.equal((await post('/billing/portal', body, lider.token)).body.error, 'no_subscription');
    assert.equal((await post('/billing/portal', body, admin.token)).status, 403);

    // O outro administrador assina com o próprio cliente; a cobrança começa no fim do período pago.
    const takeover = await post('/billing/checkout', body, lider.token);
    const next = fake.sessions.at(-1)!;
    assert.equal(takeover.body.firstChargeAt, second.items.data[0].current_period_end);
    assert.equal(next.params.subscription_data!.trial_end, takeover.body.firstChargeAt);
    assert.notEqual(next.params.customer, oldCustomer);
    // Abandonar a tela não muda o plano que está pago.
    assert.equal(ok(await lider.rpc('billing_status', mine)).plan, 'unlimited');
    const mineNow = fake.subscribe(next, { status: 'trialing' });
    assert.equal(await hook('customer.subscription.created', { id: mineNow.id }), 200);
    // O aviso atrasado da antiga não cancela nem desfaz nada.
    assert.equal(await hook('customer.subscription.updated', { id: second.id }), 200);
    assert.deepEqual([second.status, mineNow.status], ['active', 'trialing']);
    const taken = ok(await lider.rpc('billing_status', mine));
    assert.deepEqual([taken.is_payer, taken.payer_left, taken.plan], [true, false, 'up_to_25']);
    assert.equal((await post('/billing/portal', body, lider.token)).status, 200);

    // Sair da equipe e excluir a conta também cancelam a renovação.
    ok(await lider.rpc('set_member_role', { p_member_id: (admin as Person).memberId, p_role: 'ADMIN' }));
    ok(await lider.rpc('leave_organization', mine));
    await processBillingJobs(factory);
    assert.equal(mineNow.cancel_at_period_end, true);
    const third = await post('/billing/checkout', body, admin.token);
    assert.equal(third.status, 200);
    const mineToo = fake.subscribe(fake.sessions.at(-1)!, { status: 'active' });
    assert.equal(await hook('customer.subscription.created', { id: mineToo.id }), 200);
    ok(await admin.rpc('set_member_role', { p_member_id: (church.who.musico as Person).memberId, p_role: 'ADMIN' }));
    sql(`delete from auth.users where id = '${admin.userId}'`);
    await processBillingJobs(factory);
    assert.equal(mineToo.cancel_at_period_end, true);
    assert.equal(fake.customers.get(mineToo.customer)!.email, '');
    const owner = church.who.musico;

    // Abre o pagamento, é rebaixado e conclui: cancelado e estornado.
    const extraAdmin = (church.who.musico2 as Person).memberId;
    ok(await owner.rpc('set_member_role', { p_member_id: extraAdmin, p_role: 'ADMIN' }));
    assert.equal((await post('/billing/checkout', body, church.who.musico2.token)).status, 200);
    const openPage = fake.sessions.at(-1)!;
    ok(await owner.rpc('set_member_role', { p_member_id: extraAdmin, p_role: 'MUSICIAN' }));
    assert.equal(sql(`select count(*) from private.billing_jobs where customer_id = '${openPage.params.customer}'`), '1');
    await processBillingJobs(factory);
    assert.equal(openPage.status, 'expired');
    const sneaky = fake.subscribe(openPage, { status: 'active' }); // concluiu antes de expirar
    const before = fake.refunds.length;
    assert.equal(await hook('customer.subscription.created', { id: sneaky.id }), 200);
    assert.equal(await hook('invoice.paid', { parent: { subscription_details: { subscription: sneaky.id } } }), 200);
    assert.equal(sneaky.status, 'canceled');
    assert.equal(fake.refunds.length, before + 1);
    assert.equal([...fake.cards.values()].includes(sneaky.customer), false);

    // Stripe recusa a troca de plano: o portal abre sem ela, nunca com a configuração padrão.
    ok(await owner.rpc('set_member_role', { p_member_id: extraAdmin, p_role: 'ADMIN' }));
    assert.equal((await post('/billing/checkout', body, church.who.musico2.token)).status, 200);
    const payer = fake.subscribe(fake.sessions.at(-1)!, { status: 'active' });
    assert.equal(await hook('customer.subscription.created', { id: payer.id }), 200);
    fake.configurations.length = 0;
    delete process.env.STRIPE_PRICE_UNLIMITED_QUARTERLY; // muda as regras: outra configuração
    fake.refusingSwitch = true;
    assert.equal((await post('/billing/portal', body, church.who.musico2.token)).status, 200);
    assert.equal(fake.portals.at(-1).configuration, fake.configurations[0].id);
    assert.equal(fake.configurations[0].features.subscription_update.enabled, false);

    // Igreja apagada: cancela na hora. Se o Stripe falhar, fica na fila.
    ok(await owner.rpc('delete_organization', { p_organization_id: church.id, p_confirm_name: `Igreja pag ${run}` }));
    fake.failing = true;
    await processBillingJobs(factory);
    const pending = Number(sql('select count(*) from private.billing_jobs'));
    assert.ok(pending > 0);
    assert.equal(mineToo.status, 'active');
    fake.failing = false;
    assert.equal((await post('/billing/sync', {})).status, 202);
    await processBillingJobs(factory);
    assert.deepEqual([second.status, mineNow.status, mineToo.status, payer.status], ['canceled', 'canceled', 'canceled', 'canceled']);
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
