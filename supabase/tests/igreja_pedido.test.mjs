// Ministério pede mais vagas à igreja (migração 002700). Só o Supabase local.
// Uso: node --test supabase/tests/igreja_pedido.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { client, denied, fails, ok, run, signUp, sql } from './apoio.mjs';

const psql = (input) => execFileSync('docker', ['exec', '-i', 'supabase_db_4worship', 'psql', '-U', 'postgres', '-d', 'postgres', '-tAq', '-v', 'ON_ERROR_STOP=1'],
  { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
const migrate = () => psql(readFileSync(new URL('../migrations/20261228002700_pedido_de_vagas.sql', import.meta.url), 'utf8'));
migrate();
after(() => sql('update private.billing_settings set enforce = false, enforced_since = null'));

const [boss, helper, viewer, outsider, otherBoss] = await Promise.all(
  ['chefe-ped', 'membro-ped', 'olha-ped', 'fora-ped', 'outra-ped'].map(signUp));
const church = ok(await boss.rpc('create_church', { p_name: `Igreja Pedido ${run}`, p_organization_id: null }));
ok(await otherBoss.rpc('create_church', { p_name: `Outra Pedido ${run}`, p_organization_id: null }));
for (const [person, p_role] of [[helper, 'MEMBER'], [viewer, 'VIEWER']]) {
  const p_code = ok(await boss.rpc('create_church_admin_invite', { p_church_id: church, p_role }));
  ok(await person.rpc('accept_church_admin_invite', { p_code }));
}
const churchCode = ok(await boss.rpc('my_churches'))[0].code;

let n = 0;
async function ministry(label) {
  const admin = await signUp(`ped-${label}-${++n}`);
  const id = ok(await admin.rpc('create_organization', { p_name: `${label} ${run}-${n}` }));
  const musician = await signUp(`ped-musico-${label}-${n}`);
  const p_code = ok(await admin.select('organization_invites', `&organization_id=eq.${id}`))[0].code;
  ok(await musician.rpc('join_organization', { p_code }));
  const m = { id, admin, musician };
  await link(m);
  return m;
}
async function link(m) {
  ok(await m.admin.rpc('join_church', { p_organization_id: m.id, p_code: churchCode }));
  ok(await boss.rpc('approve_church_request', { p_church_id: church, p_organization_id: m.id }));
}
const request = (who, m, p_amount, p_note = null) => who.rpc('request_more_seats', { p_organization_id: m.id, p_amount, p_note });
const mine = async (m, who = m.admin) => ok(await who.rpc('organization_seat_request', { p_organization_id: m.id }));
const list = async (who = boss) => ok(await who.rpc('seat_requests', { p_church_id: church }));
const approve = (who, m, p_seats) => who.rpc('approve_seat_request', { p_organization_id: m.id, p_seats });
const decline = (who, m) => who.rpc('decline_seat_request', { p_organization_id: m.id });
const cancel = (who, m) => who.rpc('cancel_seat_request', { p_organization_id: m.id });
const fixed = (m) => sql(`select church_seats from public.organizations where id = '${m.id}'`);
const setFixed = async (m, p_seats) => ok(await boss.rpc('set_ministry_seats', { p_organization_id: m.id, p_seats }));
const setPlan = (plan) => sql(`select private.set_church_plan('${church}', '${plan}')`);
const rows = () => sql(`select count(*) from private.seat_requests where church_id = '${church}'`);

const a = await ministry('A');
const b = await ministry('B');

test('quem pede, o que é aceito e quem vê', async () => {
  for (const person of [a.musician, b.admin, boss, helper, viewer, outsider]) {
    fails(await request(person, a, 2), /not_allowed/);
    fails(await cancel(person, a), /not_allowed/);
  }
  for (const amount of [0, -1, 1001, null]) fails(await request(a.admin, a, amount), /invalid_seats/);
  fails(await request(a.admin, a, 2, 'x'.repeat(201)), /invalid_note/);
  ok(await request(a.admin, a, 2, '  Chegaram duas pessoas  '));
  const own = await mine(a);
  assert.deepEqual([own.amount, own.note, own.status, own.granted, own.decided_at], [2, 'Chegaram duas pessoas', 'PENDING', null, null]);
  // Um por ministério: o novo substitui.
  ok(await request(a.admin, a, 3, '   '));
  assert.equal(rows(), '1');
  for (const who of [boss, helper, viewer]) {
    const [item, ...rest] = await list(who);
    assert.equal(rest.length, 0);
    assert.deepEqual([item.organization_id, item.amount, item.note, item.seats, item.used], [a.id, 3, null, null, 2]);
    assert.match(item.requested_by, /^Teste ped-A-/);
    assert.doesNotMatch(JSON.stringify(item), /@|phone|email/);
  }
  for (const person of [a.admin, b.admin, outsider, otherBoss]) {
    fails(await person.rpc('seat_requests', { p_church_id: church }), /not_allowed/);
  }
  for (const person of [a.musician, b.admin, boss]) assert.equal(await mine(a, person), null);
  for (const [name, args] of [['request_more_seats', { p_organization_id: a.id, p_amount: 1, p_note: null }],
    ['organization_seat_request', { p_organization_id: a.id }], ['cancel_seat_request', { p_organization_id: a.id }],
    ['seat_requests', { p_church_id: church }], ['approve_seat_request', { p_organization_id: a.id, p_seats: 1 }],
    ['decline_seat_request', { p_organization_id: a.id }]]) denied(await client(null).rpc(name, args));
  assert.ok((await a.admin.select('seat_requests')).status >= 400);
});

test('só ADMIN e MEMBER da igreja respondem; aprovar soma ao que o ministério tem', async () => {
  for (const person of [viewer, a.admin, a.musician, b.admin, outsider, otherBoss]) {
    fails(await approve(person, a, 1), /not_allowed/);
    fails(await decline(person, a), /not_allowed/);
  }
  for (const seats of [0, 4, -1, null]) fails(await approve(boss, a, seats), /invalid_seats/);
  // Dividia as livres: usa 2, ganha 3.
  ok(await approve(helper, a, 3));
  assert.equal(fixed(a), '5');
  const own = await mine(a);
  assert.deepEqual([own.status, own.granted, typeof own.decided_at], ['APPROVED', 3, 'string']);
  assert.deepEqual(await list(), []);
  fails(await approve(boss, a, 1), /request_not_found/);
  fails(await decline(boss, a), /request_not_found/);

  // Já tinha número fixo: soma a ele. Aprovação parcial.
  ok(await request(a.admin, a, 4));
  assert.equal((await mine(a)).granted, null);
  ok(await approve(boss, a, 1));
  assert.equal(fixed(a), '6');
  ok(await cancel(a.admin, a));
  assert.equal(await mine(a), null);

  ok(await request(b.admin, b, 2));
  ok(await decline(helper, b));
  assert.deepEqual([(await mine(b)).status, (await mine(b)).granted, fixed(b)], ['DECLINED', null, '']);
  ok(await cancel(b.admin, b));
});

test('não cabendo, o pedido continua pendente e dá para aprovar menos', async () => {
  // Capacidade 10: A tem 6 fixas e B usa 2.
  ok(await request(b.admin, b, 5));
  fails(await approve(boss, b, 5), /seats_exceed_capacity/);
  fails(await approve(boss, b, 3), /seats_exceed_capacity/);
  assert.deepEqual([(await mine(b)).status, fixed(b), (await list()).length], ['PENDING', '', 1]);
  ok(await approve(boss, b, 2));
  assert.equal(fixed(b), '4');
});

test('vale com a cobrança ligada: as vagas concedidas passam a valer', async () => {
  sql('select private.set_billing_enforcement(true)');
  try {
    await setFixed(b, 2);
    const add = () => b.admin.insert('members', { organization_id: b.id, name: `P ${Math.random()}` });
    fails(await add(), /plan_limit_reached/);
    ok(await request(b.admin, b, 1));
    ok(await approve(boss, b, 1));
    ok(await add());
    fails(await add(), /plan_limit_reached/);
  } finally {
    sql('update private.billing_settings set enforce = false');
  }
});

test('igreja sem limite não recebe pedido nem aprova', async () => {
  ok(await request(a.admin, a, 1));
  sql(`select private.set_church_exemption('${church}', true)`);
  try {
    fails(await request(b.admin, b, 1), /church_unlimited/);
    fails(await approve(boss, a, 1), /church_unlimited/);
    assert.equal(fixed(a), '6');
    ok(await decline(boss, a));
  } finally {
    sql(`select private.set_church_exemption('${church}', false)`);
  }
});

test('aprovar e cancelar ao mesmo tempo: só vale o que aconteceu', async () => {
  setPlan('up_to_25');
  await setFixed(a, 6);
  for (let i = 0; i < 5; i++) {
    const before = Number(fixed(a));
    ok(await request(a.admin, a, 1));
    const [approved, cancelled] = await Promise.all([approve(boss, a, 1), cancel(a.admin, a)]);
    ok(cancelled);
    if (approved.status < 300) assert.equal(Number(fixed(a)), before + 1);
    else {
      fails(approved, /request_not_found/);
      assert.equal(Number(fixed(a)), before);
    }
  }
  setPlan('free');
});

test('sair da igreja, ser desligado, excluir a conta e desfazer a igreja', async () => {
  ok(await request(a.admin, a, 1));
  ok(await a.admin.rpc('leave_church', { p_organization_id: a.id }));
  assert.equal(await mine(a), null);
  fails(await request(a.admin, a, 1), /not_allowed/);
  await link(a);
  assert.equal(await mine(a), null);

  // Quem pediu exclui a conta: o pedido fica, sem o nome.
  const second = await signUp('ped-segundo');
  const p_code = sql(`select code from public.organization_invites where organization_id = '${a.id}'`);
  const memberId = ok(await second.rpc('join_organization', { p_code })).member_id;
  ok(await a.admin.rpc('set_member_role', { p_member_id: memberId, p_role: 'ADMIN' }));
  ok(await request(second, a, 1));
  ok(await second.rpc('delete_my_account', { p_confirm_email: second.email }));
  assert.equal((await list()).find((r) => r.organization_id === a.id).requested_by, null);

  ok(await request(b.admin, b, 1));
  ok(await boss.rpc('leave_church', { p_organization_id: b.id }));
  assert.equal(await mine(b), null);

  ok(await boss.rpc('delete_church', { p_church_id: church }));
  assert.equal(rows(), '0');
  assert.equal(await mine(a), null);
  fails(await boss.rpc('seat_requests', { p_church_id: church }), /not_allowed/);
  migrate();
});
