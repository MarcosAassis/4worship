// Fase 4 (etapa A) contra o Supabase LOCAL. Uso: node --test supabase/tests/fase4.test.mjs
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { buildChurch, client, day, denied, fails, nothing, ok, signUp, sql } from './apoio.mjs';

let A, B, anon;
before(async () => {
  anon = client(null);
  [A, B] = await Promise.all([buildChurch('f4a'), buildChurch('f4b')]);
});

const remove = (who, email = who.email) => who.rpc('delete_my_account', { p_confirm_email: email });
const users = (id) => sql(`select count(*) from auth.users where id = '${id}'`);

test('excluir conta: precisa de login, confirmação e outro administrador', async () => {
  const { admin, musico2 } = B.who;
  denied(await remove(anon, 'x@example.com'));
  fails(await remove(musico2, admin.email), /confirmation_mismatch/);
  fails(await remove(musico2, null), /confirmation_mismatch/);
  const res = await remove(admin);
  fails(res, /last_admin/);
  assert.equal(JSON.parse(res.body.details)[0].id, B.id);
  assert.equal(users(admin.userId), '1');

  // Passado o papel, o antigo administrador consegue sair.
  ok(await admin.rpc('set_member_role', { p_member_id: musico2.memberId, p_role: 'ADMIN' }));
  ok(await remove(admin, ` ${admin.email.toUpperCase()} `));
  assert.equal(users(admin.userId), '0');
  // Era líder dos dados, sem histórico: o cadastro some.
  nothing(await musico2.select('members', `&id=eq.${admin.memberId}`));

  // Depois de apagar a igreja, o único administrador também sai.
  ok(await musico2.rpc('delete_organization', { p_organization_id: B.id, p_confirm_name: ok(await musico2.select('organizations'))[0].name }));
  ok(await remove(musico2));
  assert.equal(users(musico2.userId), '0');
});

test('excluir conta: apaga dados pessoais e mantém o histórico sem identificação', async () => {
  const { admin, lider, musico, musico2 } = A.who;
  const org = { organization_id: A.id };
  const past = await A.event({ date: day(-5), status: 'PUBLISHED', leader_member_id: musico.memberId, leader_name: 'Teste musico' },
    [[musico, 'Baixo'], [musico2, 'Violão']]);
  const future = await A.event({ date: day(5), status: 'PUBLISHED', leader_member_id: musico.memberId, leader_name: 'Teste musico' },
    [[musico, 'Baixo'], [musico2, 'Violão']]);
  ok(await admin.update('setlist_songs', `event_id=eq.${past.id}`, { lead_singer_member_id: musico.memberId }));
  ok(await admin.update('setlist_songs', `event_id=eq.${future.id}`, { lead_singer_member_id: musico.memberId }));
  ok(await admin.rpc('set_no_show', { p_event_member_id: past.lines[0] }));
  ok(await admin.rpc('create_rsvp_link', { p_event_member_id: future.lines[0] }));
  ok(await musico.rpc('request_substitution', { p_event_member_id: future.lines[0], p_substitute_member_id: lider.memberId, p_reason: 'motivo' }));
  const own = { ...org, member_id: musico.memberId };
  ok(await musico.insert('unavailability', { ...own, date: day(30), reason: 'motivo-data' }));
  ok(await musico.insert('weekly_availability', { ...own, day: 'SEXTA', available: false, notes: 'motivo-semana' }));
  // Período fechado não impede a exclusão.
  ok(await lider.insert('availability_periods', { ...org, starts_on: day(20), ends_on: day(40), closed_at: new Date().toISOString() }));
  ok(await musico.rpc('save_push_subscription', {
    p_endpoint: `https://fcm.googleapis.com/fcm/send/${musico.userId}`, p_p256dh: 'A'.repeat(60), p_auth: 'B'.repeat(20) }));
  ok(await musico.rpc('accept_terms', { p_version: '2026-12' }));

  ok(await remove(musico));
  assert.equal(users(musico.userId), '0');

  const [member] = ok(await admin.select('members', `&id=eq.${musico.memberId}`));
  assert.deepEqual([member.name, member.email, member.phone, member.user_id, member.role, member.instruments],
    ['Conta excluída', null, null, null, 'MUSICIAN', []]);
  assert.ok(member.removed_at);
  const id = musico.memberId;
  for (const table of ['unavailability', 'weekly_availability', 'roster_private', 'unavailability_reasons', 'weekly_availability_notes']) {
    assert.equal(sql(`select count(*) from public.${table} where member_id = '${id}'`), '0', table);
  }
  assert.equal(sql(`select count(*) from public.substitutions where requester_member_id = '${id}'`), '0');
  assert.equal(sql(`select count(*) from private.rsvp_tokens where member_id = '${id}'`), '0');
  assert.equal(sql(`select (select count(*) from public.push_subscriptions where user_id = '${musico.userId}')
    + (select count(*) from public.terms_acceptances where user_id = '${musico.userId}')`), '0');

  // Passado: fica sem nome. Futuro: a pessoa sai. Os outros continuam.
  assert.deepEqual(ok(await admin.select('event_members', `&member_id=eq.${id}`)).map((l) => l.event_id), [past.id]);
  assert.equal(ok(await admin.select('event_members', `&member_id=eq.${musico2.memberId}&event_id=in.(${past.id},${future.id})`)).length, 2);
  const [before_] = ok(await admin.select('events', `&id=eq.${past.id}`));
  const [after] = ok(await admin.select('events', `&id=eq.${future.id}`));
  assert.deepEqual([before_.leader_member_id, before_.leader_name], [id, 'Conta excluída']);
  assert.deepEqual([after.leader_member_id, after.leader_name], [null, '']);
  assert.equal(ok(await admin.select('setlist_songs', `&event_id=eq.${past.id}`))[0].lead_singer_member_id, id);
  assert.equal(ok(await admin.select('setlist_songs', `&event_id=eq.${future.id}`))[0].lead_singer_member_id, null);

  // Cópia antiga da tela não devolve os dados nem escala de novo.
  ok(await admin.update('members', `id=eq.${id}`, { name: 'Teste musico', email: musico.email }));
  assert.equal(ok(await admin.select('members', `&id=eq.${id}`))[0].name, 'Conta excluída');
  ok(await admin.update('events', `id=eq.${past.id}`, { leader_name: 'Teste musico' }));
  assert.equal(ok(await admin.select('events', `&id=eq.${past.id}`))[0].leader_name, 'Conta excluída');
  fails(await admin.insert('event_members', { ...org, event_id: future.id, member_id: id, instrument: 'Baixo' }), /member_removed/);
  denied(await admin.update('members', `id=eq.${id}`, { removed_at: null }));

  // O login antigo, ainda não vencido, não serve mais.
  nothing(await musico.select('members'));
  denied(await remove(musico));
  denied(await musico.rpc('accept_terms', { p_version: '2026-12' }));
  denied(await musico.rpc('create_organization', { p_name: 'Outra' }));
});

test('aceite dos termos: só a própria conta grava e lê', async () => {
  const { admin, musico2 } = A.who;
  const at = ok(await musico2.rpc('accept_terms', { p_version: 'v1' }));
  assert.equal(ok(await musico2.rpc('accept_terms', { p_version: 'v1' })), at);
  assert.equal(ok(await musico2.select('terms_acceptances')).length, 1);
  nothing(await admin.select('terms_acceptances', `&user_id=eq.${musico2.userId}`));
  denied(await musico2.insert('terms_acceptances', { user_id: admin.userId, version: 'v1' }));
  denied(await musico2.update('terms_acceptances', 'version=eq.v1', { accepted_at: '2000-01-01' }));
  denied(await musico2.remove('terms_acceptances', 'version=eq.v1'));
  denied(await anon.rpc('accept_terms', { p_version: 'v1' }));
  fails(await musico2.rpc('accept_terms', { p_version: 'com espaço' }), /invalid_version/);
});

test('registro de erros: limpo, cortado, limitado e ilegível pela API', async () => {
  sql('delete from private.error_log; delete from private.error_rate');
  const who = await signUp('erros-f4');
  const jwt = `eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc_def`;
  const rsvp = 'a1'.repeat(32);
  assert.equal(ok(await who.rpc('log_error', {
    p_message: `Falha para ${who.email} tel (11) 98888-7777 Bearer abc.def access_token=xyz123 ${jwt}`,
    p_stack: `at f (https://app.example.com/assets/index.js:1:200)\nhttps://app.example.com/#rsvp=${rsvp}\n${'x y '.repeat(2000)}`,
    p_path: `/escalas?email=${who.email}#access_token=segredo`, p_app_version: '1.0.0', p_source: 'window',
  })), true);
  const row = sql("select message || '|' || stack || '|' || path from private.error_log");
  for (const secret of [who.email, '98888', 'abc.def', 'xyz123', 'eyJ', rsvp, 'segredo', 'email=']) {
    assert.ok(!row.includes(secret), secret);
  }
  assert.match(row, /index\.js:1:200/);
  assert.match(row, /\|\/escalas$/);
  assert.equal(sql('select length(message) <= 500 and length(stack) <= 2000 from private.error_log'), 't');
  assert.equal(ok(await who.rpc('log_error', { p_message: '   ' })), false);

  const send = async (c, n) => {
    const results = [];
    for (let i = 0; i < n; i++) results.push(ok(await c.rpc('log_error', { p_message: `erro ${i}` })));
    return results.filter(Boolean).length;
  };
  assert.equal(await send(who, 22), 19);
  assert.equal(await send(anon, 32), 30);
  // O limite de quem não está logado não bloqueia quem está.
  assert.equal(await send(A.who.lider, 1), 1);
  // O esquema "private" não é exposto pela API.
  assert.ok((await who.select('error_log')).status >= 400);
  assert.ok((await anon.select('error_log')).status >= 400);
  sql('delete from private.error_log; delete from private.error_rate');
});
