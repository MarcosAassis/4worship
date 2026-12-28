// Fase 4 (etapa B): limite de pessoas e isenção, no Supabase LOCAL.
// Uso: node --test supabase/tests/planos.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildChurch, client, denied, fails, ok, run, signUp, sql } from './apoio.mjs';

let A, B;
before(async () => {
  [A, B] = await Promise.all([buildChurch('pla'), buildChurch('plb')]);
});
after(() => sql('update private.billing_settings set enforce = false, enforced_since = null'));

const add = (church, who = church.who.lider) =>
  who.insert('members', { ...church.org, name: `Pessoa ${Math.random()}` });
const status = async (church, who = church.who.admin) =>
  ok(await who.rpc('billing_status', { p_organization_id: church.id }));
const enforce = (on) => sql(`select private.set_billing_enforcement(${on})`);
const plan = (church, name, state) => sql(`insert into private.billing_accounts (organization_id, subscription_id, status, plan)
  values ('${church.id}', 'sub_${name}_${state}', '${state}', '${name}')
  on conflict (organization_id) do update set plan = excluded.plan, status = excluded.status`);
const fill = (church, total) => sql(`insert into public.members (organization_id, name)
  select '${church.id}', 'P' || n || random() from generate_series(1, ${total} -
    (select count(*) from public.members where organization_id = '${church.id}' and removed_at is null)) n`);

test('desligado: sem limite; só o dono do projeto liga, isenta ou grava', async () => {
  const { admin, musico } = A.who;
  fill(A, 12);
  ok(await add(A));
  assert.deepEqual([(await status(A)).enforced, (await status(A)).limit], [false, null]);
  for (const who of [admin, client(null)]) {
    for (const [name, args] of [
      ['set_billing_enforcement', { p_on: true }],
      ['grant_billing_exemption', { p_organization_id: A.id }],
      ['set_billing_secret', { p_secret: 'x'.repeat(40) }],
    ]) assert.ok((await who.rpc(name, args)).status >= 400, name);
  }
  denied(await admin.rpc('billing_apply', { p_secret: 'x'.repeat(40), p_organization_id: A.id, p_data: {} }));
  denied(await client(null).rpc('billing_jobs_pending', { p_secret: null }));
  denied(await admin.rpc('billing_checkout_context', { p_secret: 'errado', p_organization_id: A.id }));
  assert.ok((await admin.select('billing_accounts')).status >= 400);
  // Músico vê o uso, não a assinatura. Outra igreja não vê nada.
  const seen = await status(A, musico);
  assert.equal(seen.can_manage_billing, false);
  assert.ok(!('subscription' in seen));
  denied(await B.who.admin.rpc('billing_status', { p_organization_id: A.id }));
});

test('ligado: barra só gente nova, em todos os caminhos', async () => {
  enforce(true);
  try {
    // A já passou de 10: ninguém sai e quem está continua podendo ser editado.
    const before_ = (await status(A)).people;
    assert.ok(before_ > 10);
    const full = await add(A);
    fails(full, /plan_limit_reached/);
    assert.deepEqual(JSON.parse(full.body.details), { limit: 10, people: before_ });
    ok(await A.who.lider.update('members', `id=eq.${A.who.musico.memberId}`, { phone: '1' }));
    // Quem é de fora, ou não pode cadastrar, é recusado sem saber do limite.
    for (const stranger of [B.who.admin, A.who.musico]) {
      const res = await add(A, stranger);
      denied(res);
      assert.doesNotMatch(JSON.stringify(res.body), /plan_limit|people/);
    }
    const late = await signUp('tarde-pl');
    fails(await late.rpc('join_organization', { p_code: A.code }), /plan_limit_reached/);
    // Quem já é da equipe entra de novo pelo código sem problema.
    assert.equal(ok(await A.who.musico.rpc('join_organization', { p_code: A.code })).ok, true);
    // Cadastro feito pelo líder é assumido pela pessoa: não é gente nova.
    const known = await signUp('conhecido-pl');
    sql(`update public.members set email = '${known.email}' where id =
      (select id from public.members where organization_id = '${A.id}' and user_id is null limit 1)`);
    sql(`update auth.users set email_confirmed_at = now() where id = '${known.userId}'`);
    assert.equal(ok(await known.rpc('join_organization', { p_code: A.code })).ok, true);

    // Grátis: entra até a décima pessoa, inclusive em pedidos simultâneos.
    fill(B, 9);
    const both = await Promise.all([add(B), add(B), add(B)]);
    assert.equal(both.filter((r) => r.status < 300).length, 1);
    fails(await add(B), /plan_limit_reached/);
    // Cadastro de conta excluída não conta.
    sql(`update public.members set removed_at = now() where id =
      (select id from public.members where organization_id = '${B.id}' and user_id is null limit 1)`);
    ok(await add(B));

    plan(B, 'up_to_25', 'trialing');
    fill(B, 24);
    // Pedido com várias pessoas não passa do limite.
    fails(await B.who.lider.insert('members', [1, 2].map((n) => ({ ...B.org, name: `Lote ${n}` }))), /plan_limit_reached/);
    ok(await add(B));
    fails(await add(B), /plan_limit_reached/);
    plan(B, 'unlimited', 'past_due');
    ok(await add(B));
    assert.deepEqual([(await status(B)).plan, (await status(B)).limit], ['unlimited', null]);
    plan(B, 'unlimited', 'canceled');
    fails(await add(B), /plan_limit_reached/);
    assert.equal((await status(B)).limit, 10);
  } finally {
    enforce(false);
  }
});

test('isenção do piloto: 12 meses a partir de quando a cobrança é ligada', async () => {
  sql('update private.billing_settings set enforce = false, enforced_since = null');
  sql(`select private.grant_billing_exemption('${A.id}', 12)`);
  sql(`update private.billing_exemptions set granted_at = now() - interval '2 years' where organization_id = '${A.id}'`);
  enforce(true);
  try {
    const months = () => sql(`select round(extract(epoch from private.exempt_until('${A.id}') - now()) / 86400)`);
    assert.ok(Number(months()) >= 364);
    ok(await add(A));
    assert.equal((await status(A)).limit, null);
    // Religar não recomeça o prazo.
    sql("update private.billing_settings set enforced_since = now() - interval '13 months'");
    enforce(true);
    fails(await add(A), /plan_limit_reached/);
    // Apagar a igreja continua funcionando.
    const name = `Igreja pla ${run}`;
    ok(await A.who.admin.rpc('delete_organization', { p_organization_id: A.id, p_confirm_name: name }));
    assert.equal(sql(`select count(*) from private.billing_exemptions where organization_id = '${A.id}'`), '0');
  } finally {
    enforce(false);
  }
});

test('aviso atrasado de quem deixou de ser administrador entra na fila de cancelamento', async () => {
  const secret = 'segredo-de-cobranca-somente-de-teste-local';
  sql(`select private.set_billing_secret('${secret}')`);
  const jobs = () => sql("select count(*) from private.billing_jobs where subscription_id = 'sub_atrasada'");
  const apply = (cancel_at) => client(null).rpc('billing_apply', {
    p_secret: secret, p_organization_id: B.id,
    p_data: { subscription_id: 'sub_atrasada', customer_id: 'cus_atrasado', status: 'active',
      payer_user_id: B.who.admin.userId, observed_at: Date.now(), cancel_at },
  });
  sql(`delete from private.billing_accounts where organization_id = '${B.id}'`);
  assert.equal(ok(await apply(null)), 'ok');
  // Agora quem assinou deixou de ser administrador.
  sql('delete from private.billing_jobs');
  sql(`update public.members set role = 'ADMIN' where id = '${B.who.lider.memberId}'`);
  sql(`update public.members set role = 'MUSICIAN' where id = '${B.who.admin.memberId}'`);
  sql('delete from private.billing_jobs');
  assert.equal(ok(await apply(null)), 'ok');
  assert.equal(jobs(), '1');
  // Depois de cancelada a renovação, não volta para a fila.
  sql('delete from private.billing_jobs');
  ok(await apply(Math.floor(Date.now() / 1000) + 3600));
  assert.equal(jobs(), '0');
});

test('assinatura nova de quem não é administrador não é aceita', async () => {
  const secret = 'segredo-de-cobranca-somente-de-teste-local';
  const res = await client(null).rpc('billing_apply', {
    p_secret: secret, p_organization_id: B.id,
    p_data: { subscription_id: 'sub_de_fora', customer_id: 'cus_de_fora', status: 'active',
      payer_user_id: B.who.musico.userId, observed_at: Date.now() },
  });
  assert.equal(ok(res), 'not_admin');
  assert.equal(sql("select count(*) from private.billing_accounts where subscription_id = 'sub_de_fora'"), '0');
});

test('toda assinatura já aceita é lembrada: aviso atrasado nunca vira not_admin', async () => {
  const secret = 'segredo-de-cobranca-somente-de-teste-local';
  const apply = async (subscription_id, status, payer) => ok(await client(null).rpc('billing_apply', {
    p_secret: secret, p_organization_id: B.id,
    p_data: { subscription_id, status, customer_id: 'cus_historico', payer_user_id: payer, observed_at: Date.now() },
  }));
  sql(`delete from private.billing_accounts where organization_id = '${B.id}'`);
  sql(`insert into private.billing_customers (customer_id, organization_id, user_id)
    values ('cus_historico', '${B.id}', null)`);
  const payer = B.who.lider.userId;
  assert.equal(await apply('sub_primeira', 'active', payer), 'ok');
  assert.equal(await apply('sub_primeira', 'canceled', payer), 'ok');
  assert.equal(await apply('sub_segunda', 'active', payer), 'ok');
  sql(`update public.members set role = 'ADMIN' where id = '${B.who.musico.memberId}'`);
  sql(`update public.members set role = 'MUSICIAN' where id = '${B.who.lider.memberId}'`);
  assert.equal(await apply('sub_primeira', 'canceled', payer), 'stale');
  assert.equal(await apply('sub_primeira', 'active', payer), 'stale');
});
