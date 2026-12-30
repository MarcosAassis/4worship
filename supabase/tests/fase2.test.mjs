// Fase 2 contra o Supabase LOCAL. Uso: node --test supabase/tests/fase2.test.mjs
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { buildChurch, client, day, denied, fails, nothing, ok, run, sql } from './apoio.mjs';

let A, B, anon;
const SECRET = 'segredo-somente-de-teste-local-0123456789';

before(async () => {
  anon = client(null);
  [A, B] = await Promise.all([buildChurch('f2a'), buildChurch('f2b')]);
  sql(`select private.set_push_secret('${SECRET}')`);
});

const line = async (who, id) => ok(await who.select('event_members', `&id=eq.${id}`))[0];

test('link de confirmação: sem login, só o necessário e só uma linha', async () => {
  const { admin, lider, musico, musico2 } = A.who;
  const event = await A.event({ date: day(7), status: 'PUBLISHED' }, [[musico, 'Baixo'], [musico2, 'Violão']]);
  const [mine, other] = event.lines;

  denied(await musico.rpc('create_rsvp_link', { p_event_member_id: mine }));
  denied(await B.who.admin.rpc('create_rsvp_link', { p_event_member_id: mine }));
  denied(await anon.rpc('create_rsvp_link', { p_event_member_id: mine }));
  const token = ok(await lider.rpc('create_rsvp_link', { p_event_member_id: mine }));
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.equal(sql(`select count(*) from private.rsvp_tokens where token_hash = sha256('${token}'::bytea)`), '1');

  const view = ok(await anon.rpc('view_rsvp', { p_token: token }));
  assert.equal(view.ok, true);
  assert.equal(view.instrument, 'Baixo');
  assert.equal(view.setlist.length, 1);
  assert.doesNotMatch(JSON.stringify(view), /@example\.com|phone|reason|[0-9a-f]{8}-[0-9a-f]{4}-/);
  assert.deepEqual(ok(await anon.rpc('view_rsvp', { p_token: 'f'.repeat(64) })), { ok: false, error: 'invalid_link' });

  fails(await anon.rpc('respond_rsvp', { p_token: token, p_status: 'PENDING' }), /invalid_status/);
  assert.equal(ok(await anon.rpc('respond_rsvp', { p_token: token, p_status: 'DECLINED', p_reason: 'consulta' })).ok, true);
  assert.equal((await line(admin, mine)).status, 'DECLINED');
  assert.equal((await line(admin, other)).status, 'PENDING');
  assert.equal(ok(await lider.select('roster_private', `&event_member_id=eq.${mine}`))[0].decline_reason, 'consulta');
  assert.doesNotMatch(JSON.stringify(ok(await anon.rpc('view_rsvp', { p_token: token }))), /consulta/);

  // Vencido, revogado, rascunho e linha que mudou de pessoa.
  sql(`update private.rsvp_tokens set expires_at = now() - interval '1 second' where token_hash = sha256('${token}'::bytea)`);
  assert.equal(ok(await anon.rpc('view_rsvp', { p_token: token })).ok, false);
  const second = ok(await admin.rpc('create_rsvp_link', { p_event_member_id: mine }));
  ok(await admin.rpc('unpublish_event', { p_event_id: event.id }));
  assert.equal(ok(await anon.rpc('respond_rsvp', { p_token: second, p_status: 'CONFIRMED' })).ok, false);
  ok(await admin.update('events', `id=eq.${event.id}`, { status: 'PUBLISHED' }));
  assert.equal(ok(await anon.rpc('view_rsvp', { p_token: second })).ok, true);
  ok(await admin.update('event_members', `id=eq.${mine}`, { member_id: A.who.musico3.memberId }));
  assert.equal(ok(await anon.rpc('view_rsvp', { p_token: second })).ok, false);
  nothing(await admin.select('roster_private', `&event_member_id=eq.${mine}`));
});

test('motivo de ausência: só a liderança e a própria pessoa leem', async () => {
  const { admin, lider, musico, musico2 } = A.who;
  const event = await A.event({ date: day(8), status: 'PUBLISHED' });
  const own = { ...A.org, member_id: musico.memberId };
  ok(await musico.rpc('respond_to_event', { p_event_member_id: event.lines[0], p_status: 'DECLINED', p_reason: 'segredo-recusa' }));
  ok(await musico.insert('unavailability', { ...own, date: day(40), reason: 'segredo-data' }));
  ok(await musico.insert('weekly_availability', { ...own, day: 'SEXTA', available: false, notes: 'segredo-semana' }));

  const tables = ['event_members', 'unavailability', 'weekly_availability', 'roster_private',
    'unavailability_reasons', 'weekly_availability_notes'];
  const read = async (who) =>
    JSON.stringify(await Promise.all(tables.map(async (t) => ok(await who.select(t, `&organization_id=eq.${A.id}`)))));
  for (const who of [musico, lider, admin]) {
    const all = await read(who);
    for (const secret of ['segredo-recusa', 'segredo-data', 'segredo-semana']) assert.match(all, new RegExp(secret));
  }
  const other = await read(musico2);
  assert.doesNotMatch(other, /segredo/);
  // Continua vendo quem recusou e as datas.
  assert.equal((await line(musico2, event.lines[0])).status, 'DECLINED');
  assert.ok(ok(await musico2.select('unavailability', `&member_id=eq.${musico.memberId}`)).length);
  assert.doesNotMatch(await read(B.who.admin), /segredo/);
  denied(await anon.select('roster_private'));
  denied(await lider.insert('roster_private', { ...own, event_member_id: event.lines[0] }));

  // null não apaga (é o que o app atual envia); '' apaga.
  const notes = () => musico.select('weekly_availability_notes', `&member_id=eq.${musico.memberId}`);
  ok(await musico.update('weekly_availability', `member_id=eq.${musico.memberId}&day=eq.SEXTA`, { notes: null }));
  assert.equal(ok(await notes())[0].notes, 'segredo-semana');
  ok(await musico.update('weekly_availability', `member_id=eq.${musico.memberId}&day=eq.SEXTA`, { notes: '' }));
  nothing(await notes());
  // Voltar a confirmar apaga o motivo da recusa.
  ok(await musico.rpc('respond_to_event', { p_event_member_id: event.lines[0], p_status: 'CONFIRMED' }));
  assert.equal(ok(await lider.select('roster_private', `&event_member_id=eq.${event.lines[0]}`))[0].decline_reason, null);
});

test('falta: só liderança, culto de hoje ou passado, e pode desfazer', async () => {
  const { admin, lider, musico, musico2 } = A.who;
  const past = await A.event({ date: day(-3), status: 'PUBLISHED' });
  assert.equal(ok(await admin.select('events', `&id=eq.${past.id}`))[0].status, 'COMPLETED');
  const today = await A.event({ date: day(0), time: '23:59', status: 'PUBLISHED' });
  const future = await A.event({ date: day(2), status: 'PUBLISHED' });
  const draft = await A.event({ date: day(-1) });
  const mark = (who, id, value = true) => who.rpc('set_no_show', { p_event_member_id: id, p_no_show: value });
  const info = (who, id) => who.select('roster_private', `&event_member_id=eq.${id}`);

  denied(await mark(musico, past.lines[0]));
  denied(await mark(B.who.admin, past.lines[0]));
  denied(await mark(anon, past.lines[0]));
  fails(await mark(lider, future.lines[0]), /future_date/);
  fails(await mark(lider, draft.lines[0]), /not_published/);
  ok(await mark(lider, today.lines[0]));
  ok(await mark(admin, past.lines[0]));

  assert.ok(ok(await info(lider, past.lines[0]))[0].no_show_at);
  assert.ok(ok(await info(musico, past.lines[0]))[0].no_show_at);
  nothing(await info(musico2, past.lines[0]));
  nothing(await info(B.who.admin, past.lines[0]));
  denied(await musico.update('roster_private', `event_member_id=eq.${past.lines[0]}`, { no_show_at: null }));
  ok(await mark(lider, past.lines[0], false));
  assert.equal(ok(await info(lider, past.lines[0]))[0].no_show_at, null);

  ok(await musico.rpc('respond_to_event', { p_event_member_id: today.lines[0], p_status: 'DECLINED' }));
  // Avisou antes do início: a falta marcada sai e não pode voltar.
  assert.equal(ok(await info(lider, today.lines[0]))[0].no_show_at, null);
  fails(await mark(lider, today.lines[0]), /already_declined/);
});

test('sem período de restrições: período antigo fechado não tranca datas (arquivo 002000)', async () => {
  const { lider, musico, musico2 } = A.who;
  const range = { starts_on: day(60), ends_on: day(90) };
  denied(await musico.insert('availability_periods', { ...A.org, ...range }));
  denied(await B.who.admin.insert('availability_periods', { ...A.org, ...range }));
  const [period] = ok(await lider.insert('availability_periods', { ...A.org, title: 'Mês', ...range }));
  assert.equal(ok(await musico.select('availability_periods', `&id=eq.${period.id}`)).length, 1);
  nothing(await B.who.admin.select('availability_periods', `&id=eq.${period.id}`));
  nothing(await musico.update('availability_periods', `id=eq.${period.id}`, { closed_at: new Date().toISOString() }));

  const own = { ...A.org, member_id: musico.memberId };
  const [row] = ok(await musico.insert('unavailability', { ...own, date: day(61) }));
  ok(await lider.update('availability_periods', `id=eq.${period.id}`, { closed_at: new Date().toISOString() }));
  ok(await musico.insert('unavailability', { ...own, date: day(62) }));
  ok(await musico.update('unavailability', `id=eq.${row.id}`, { date: day(99) }));
  ok(await musico.remove('unavailability', `id=eq.${row.id}`));
  ok(await musico.insert('unavailability', { ...own, date: day(100) }));
  ok(await lider.insert('unavailability', { ...own, date: day(63) }));

  // Prazo vencido também não tranca.
  ok(await lider.update('availability_periods', `id=eq.${period.id}`, { closed_at: null, closes_at: new Date(Date.now() - 1000).toISOString() }));
  ok(await musico.insert('unavailability', { ...own, date: day(64) }));

  // Com período fechado, sair da equipe continua funcionando.
  ok(await musico2.insert('unavailability', { ...A.org, member_id: musico2.memberId, date: day(65) }));
  ok(await lider.update('availability_periods', `id=eq.${period.id}`, { closed_at: new Date().toISOString() }));
  ok(await musico2.rpc('leave_organization', { p_organization_id: A.id }));
  musico2.memberId = ok(await musico2.rpc('join_organization', { p_code: A.code })).member_id;
});

test('substituição: pedido, aceite e aprovação', async () => {
  const { admin, lider, musico, musico2, musico3 } = A.who;
  const event = await A.event({ date: day(9), status: 'PUBLISHED' });
  const [mine] = event.lines;
  const ask = (who, sub) => who.rpc('request_substitution', { p_event_member_id: mine, p_substitute_member_id: sub, p_reason: 'motivo-troca' });

  denied(await ask(musico2, musico3.memberId));
  fails(await ask(musico, musico.memberId), /invalid_substitute/);
  fails(await ask(musico, B.who.musico.memberId), /invalid_substitute/);
  const id = ok(await ask(musico, musico2.memberId));
  fails(await ask(musico, musico3.memberId), /already_requested/);
  denied(await musico.insert('substitutions', { ...A.org }));

  const reason = (who) => who.select('substitution_reasons', `&substitution_id=eq.${id}`);
  for (const who of [musico, lider, admin]) assert.equal(ok(await reason(who))[0].reason, 'motivo-troca');
  nothing(await reason(musico2));
  nothing(await reason(B.who.admin));
  nothing(await musico3.select('substitutions', `&id=eq.${id}`));
  assert.equal(ok(await musico2.select('substitutions', `&id=eq.${id}`)).length, 1);

  fails(await lider.rpc('decide_substitution', { p_substitution_id: id, p_approve: true }), /invalid_status/);
  denied(await musico3.rpc('respond_substitution', { p_substitution_id: id, p_accept: true }));
  ok(await musico2.rpc('respond_substitution', { p_substitution_id: id, p_accept: true }));
  denied(await musico.rpc('decide_substitution', { p_substitution_id: id, p_approve: true }));
  denied(await B.who.admin.rpc('decide_substitution', { p_substitution_id: id, p_approve: true }));
  ok(await lider.rpc('decide_substitution', { p_substitution_id: id, p_approve: true }));
  const after = await line(admin, mine);
  assert.equal(after.member_id, musico2.memberId);
  assert.equal(after.status, 'CONFIRMED');

  // Pedido em aberto cai quando a liderança troca a pessoa por fora.
  const again = ok(await ask(musico2, musico3.memberId));
  ok(await admin.update('event_members', `id=eq.${mine}`, { member_id: musico.memberId }));
  assert.equal(ok(await admin.select('substitutions', `&id=eq.${again}`))[0].status, 'CANCELLED');
  const third = ok(await ask(musico, musico3.memberId));
  denied(await musico3.rpc('cancel_substitution', { p_substitution_id: third }));
  ok(await musico.rpc('cancel_substitution', { p_substitution_id: third }));
});

test('substituição sem indicar: a liderança escolhe quem entra', async () => {
  const { admin, lider, musico, musico2, musico3 } = A.who;
  const event = await A.event({ date: day(11), status: 'PUBLISHED' });
  const [mine] = event.lines;
  const id = ok(await musico.rpc('request_substitution', { p_event_member_id: mine, p_substitute_member_id: null, p_reason: null }));
  const assign = (who, member) => who.rpc('assign_substitution', { p_substitution_id: id, p_member_id: member });

  nothing(await musico2.select('substitutions', `&id=eq.${id}`));
  denied(await assign(musico, musico2.memberId));
  denied(await assign(B.who.admin, musico2.memberId));
  fails(await assign(lider, musico.memberId), /invalid_substitute/);
  fails(await assign(lider, B.who.musico.memberId), /invalid_substitute/);
  fails(await lider.rpc('decide_substitution', { p_substitution_id: id, p_approve: true }), /invalid_status/);
  ok(await assign(lider, musico2.memberId));
  const after = await line(admin, mine);
  assert.equal(after.member_id, musico2.memberId);
  assert.equal(after.status, 'PENDING');
  assert.equal(ok(await admin.select('substitutions', `&id=eq.${id}`))[0].status, 'APPROVED');
  fails(await assign(lider, musico3.memberId), /invalid_status/);

  const other = ok(await musico2.rpc('request_substitution', { p_event_member_id: mine, p_substitute_member_id: null }));
  ok(await lider.rpc('decide_substitution', { p_substitution_id: other, p_approve: false }));
  assert.equal((await line(admin, mine)).member_id, musico2.memberId);
});

test('datas, fuso e publicação', async () => {
  const { admin, lider, musico } = A.who;
  const past = await A.event({ date: day(-2) });
  fails(await lider.update('events', `id=eq.${past.id}`, { status: 'PUBLISHED' }), /past_date/);
  fails(await lider.rpc('create_rsvp_link', { p_event_member_id: past.lines[0] }), /past_date/);
  const next = await A.event({ date: day(5) });
  const read = async () => ok(await admin.select('events', `&id=eq.${next.id}`))[0];
  assert.equal((await read()).published_at, null);
  ok(await lider.update('events', `id=eq.${next.id}`, { status: 'PUBLISHED' }));
  const published = (await read()).published_at;
  assert.ok(published);
  fails(await lider.update('events', `id=eq.${next.id}`, { date: day(-1) }), /past_date/);
  // Tela desatualizada não volta a escala para rascunho.
  ok(await lider.update('events', `id=eq.${next.id}`, { status: 'DRAFT', title: 'Editado' }));
  assert.equal((await read()).status, 'PUBLISHED');
  assert.equal((await read()).published_at, published);
  denied(await lider.update('events', `id=eq.${next.id}`, { published_at: null }));
  denied(await musico.rpc('unpublish_event', { p_event_id: next.id }));
  ok(await lider.rpc('unpublish_event', { p_event_id: next.id }));
  assert.equal((await read()).status, 'DRAFT');

  fails(await admin.update('organizations', `id=eq.${A.id}`, { time_zone: 'Marte/Base' }), /invalid_time_zone/);
  assert.equal(ok(await admin.update('organizations', `id=eq.${A.id}`, { time_zone: 'America/Manaus' })).length, 1);
});

test('notificações: cada um cadastra o próprio aparelho; só o servidor lê os dos outros', async () => {
  const { admin, lider, musico, musico2 } = A.who;
  const keys = { p_p256dh: 'B'.repeat(87), p_auth: 'a'.repeat(22) };
  const endpoint = (name) => `https://fcm.googleapis.com/fcm/send/${name}-${run}`;
  for (const [name, who] of Object.entries({ admin, lider, musico, musico2 })) {
    ok(await who.rpc('save_push_subscription', { p_endpoint: endpoint(name), ...keys }));
  }
  fails(await musico.rpc('save_push_subscription', { p_endpoint: 'https://127.0.0.1/x', ...keys }), /check/);
  denied(await anon.rpc('save_push_subscription', { p_endpoint: endpoint('z'), ...keys }));
  assert.equal(ok(await musico.select('push_subscriptions')).length, 1);
  assert.equal(ok(await admin.select('push_subscriptions')).length, 1);

  const event = await A.event({ date: day(11), status: 'PUBLISHED' });
  const targets = (who, args) => who.rpc('push_targets', { p_secret: SECRET, ...args });
  const names = (res) => ok(res).targets.map((t) => t.endpoint.split('/').pop().split('-')[0]).sort();

  denied(await admin.rpc('push_targets', { p_secret: 'x'.repeat(40), p_kind: 'event_published', p_id: event.id }));
  denied(await targets(musico, { p_kind: 'event_published', p_id: event.id }));
  denied(await targets(B.who.admin, { p_kind: 'event_published', p_id: event.id }));
  assert.deepEqual(names(await targets(admin, { p_kind: 'event_published', p_id: event.id })), ['musico']);

  const [mine] = event.lines;
  denied(await targets(musico, { p_kind: 'rsvp_declined', p_id: mine }));
  const token = ok(await admin.rpc('create_rsvp_link', { p_event_member_id: mine }));
  ok(await anon.rpc('respond_rsvp', { p_token: token, p_status: 'DECLINED', p_reason: 'motivo-oculto' }));
  const viaLink = await targets(anon, { p_kind: 'rsvp_link_declined', p_token: token });
  assert.deepEqual(names(viaLink), ['admin', 'lider']);
  assert.doesNotMatch(JSON.stringify(viaLink.body), /motivo-oculto/);
  assert.deepEqual(names(await targets(musico, { p_kind: 'rsvp_declined', p_id: mine })), ['admin', 'lider']);

  const sub = ok(await musico.rpc('request_substitution', { p_event_member_id: mine, p_substitute_member_id: musico2.memberId }));
  assert.deepEqual(names(await targets(musico, { p_kind: 'substitution_requested', p_id: sub })), ['musico2']);
  denied(await targets(musico2, { p_kind: 'substitution_requested', p_id: sub }));
  ok(await musico2.rpc('respond_substitution', { p_substitution_id: sub, p_accept: true }));
  assert.deepEqual(names(await targets(musico2, { p_kind: 'substitution_accepted', p_id: sub })), ['admin', 'lider']);
  ok(await lider.rpc('decide_substitution', { p_substitution_id: sub, p_approve: false }));
  assert.deepEqual(names(await targets(lider, { p_kind: 'substitution_decided', p_id: sub })), ['musico', 'musico2']);

  denied(await anon.rpc('remove_push_subscription', { p_secret: 'x'.repeat(40), p_endpoint: endpoint('musico') }));
  ok(await musico.remove('push_subscriptions', `endpoint=eq.${endpoint('musico')}`));
});

test('envio de e-mail: só liderança, cota menor para conta nova e limite por destinatário', async () => {
  const { admin, musico, musico2 } = A.who;
  const event = await A.event({ date: day(12), status: 'PUBLISHED' }, [[musico, 'Baixo'], [musico2, 'Violão']]);
  const args = { p_organization_id: A.id, p_event_member_id: event.lines[0] };
  denied(await musico.rpc('reserve_email', args));
  denied(await B.who.admin.rpc('reserve_email', args));
  denied(await anon.rpc('reserve_email', args));
  assert.equal(ok(await admin.rpc('reserve_email', args)).email, musico.email);
  assert.equal(ok(await B.who.admin.rpc('reserve_email', { ...args, p_organization_id: B.id })).error, 'not_sendable');

  // Conta nova: 5 por dia para o mesmo endereço, somando todas as contas novas.
  for (let i = 0; i < 4; i += 1) assert.equal(ok(await admin.rpc('reserve_email', args)).ok, true);
  assert.equal(ok(await admin.rpc('reserve_email', args)).error, 'recipient_limit');
  const other = ok(await B.who.admin.insert('members', { ...B.org, name: 'x', email: musico.email.toUpperCase() }))[0];
  const otherEvent = await B.event({ date: day(12), status: 'PUBLISHED' }, [[{ memberId: other.id }, 'Baixo']]);
  const fromB = { p_organization_id: B.id, p_event_member_id: otherEvent.lines[0] };
  assert.equal(ok(await B.who.admin.rpc('reserve_email', fromB)).error, 'recipient_limit');

  // 30 por dia na conta/igreja nova.
  const second = { ...args, p_event_member_id: event.lines[1] };
  sql(`insert into private.email_sends (user_id, organization_id, recipient_hash, is_new)
       select '${admin.userId}', '${A.id}', sha256(convert_to(i::text, 'UTF8')), true from generate_series(1, 25) i`);
  assert.equal(ok(await admin.rpc('reserve_email', second)).error, 'daily_limit');

  // Conta e igreja antigas não são barradas pelo que as novas gastaram.
  sql(`update auth.users set created_at = now() - interval '30 days' where id = '${admin.userId}';
       update public.organizations set created_at = now() - interval '30 days' where id = '${A.id}'`);
  assert.equal(ok(await admin.rpc('reserve_email', args)).ok, true);
});

test('depois que o culto começa, o músico não responde e a falta pode ser registrada', async () => {
  const { admin, lider, musico } = A.who;
  const past = await A.event({ date: day(-4), status: 'PUBLISHED' }, [[musico, 'Baixo'], [lider, 'Violão']]);
  const [mine, leaders] = past.lines;
  const respond = (who, id) => who.rpc('respond_to_event', { p_event_member_id: id, p_status: 'DECLINED', p_reason: 'tarde' });
  fails(await respond(musico, mine), /event_started/);
  ok(await lider.rpc('set_no_show', { p_event_member_id: mine }));
  // A liderança altera; virando "não pode", a falta sai.
  ok(await admin.update('event_members', `id=eq.${mine}`, { status: 'DECLINED' }));
  assert.equal(ok(await admin.select('roster_private', `&event_member_id=eq.${mine}`))[0].no_show_at, null);
  ok(await respond(lider, leaders));
});

test('apagar a igreja continua funcionando com os dados novos', async () => {
  const { admin, musico, musico2 } = B.who;
  const event = await B.event({ date: day(4), status: 'PUBLISHED' });
  ok(await admin.rpc('create_rsvp_link', { p_event_member_id: event.lines[0] }));
  ok(await musico.rpc('request_substitution', { p_event_member_id: event.lines[0], p_substitute_member_id: musico2.memberId, p_reason: 'x' }));
  ok(await musico.insert('unavailability', { ...B.org, member_id: musico.memberId, date: day(4), reason: 'x' }));
  ok(await admin.insert('availability_periods', { ...B.org, starts_on: day(1), ends_on: day(10), closed_at: new Date().toISOString() }));
  ok(await admin.rpc('delete_organization', { p_organization_id: B.id, p_confirm_name: `Igreja f2b ${run}` }));
  nothing(await admin.select('organizations'));
});

test('mudar a função: volta a pendente, avisa e mantém o link (arquivo 001000)', async () => {
  const { admin, lider, musico, musico2 } = A.who;
  const event = await A.event({ date: day(12), status: 'PUBLISHED' }, [[musico, 'Baixo']]);
  const [mine] = event.lines;
  const token = ok(await lider.rpc('create_rsvp_link', { p_event_member_id: mine }));
  assert.ok((await line(admin, mine)).linked_at);
  ok(await musico.rpc('respond_to_event', { p_event_member_id: mine, p_status: 'DECLINED', p_reason: 'motivo-antigo' }));

  // Ninguém grava as colunas do aviso pela API, e músico não troca a função.
  denied(await lider.update('event_members', `id=eq.${mine}`, { previous_instrument: 'Violão' }));
  denied(await lider.update('event_members', `id=eq.${mine}`, { linked_at: null }));
  nothing(await musico.update('event_members', `id=eq.${mine}`, { instrument: 'Violão' }));
  const push = (who) => who.rpc('push_targets', { p_secret: SECRET, p_kind: 'function_changed', p_id: mine });
  denied(await push(lider));

  // Mesmo que a tela mande "confirmado" junto, quem já respondeu volta a pendente.
  ok(await lider.update('event_members', `id=eq.${mine}`, { instrument: 'Violão', status: 'CONFIRMED' }));
  let row = await line(admin, mine);
  assert.deepEqual([row.status, row.previous_instrument, row.responded_at], ['PENDING', 'Baixo', null]);
  assert.equal(ok(await lider.select('roster_private', `&event_member_id=eq.${mine}`))[0].decline_reason, null);

  const view = ok(await anon.rpc('view_rsvp', { p_token: token }));
  assert.deepEqual([view.ok, view.instrument, view.previous_instrument, view.status], [true, 'Violão', 'Baixo', 'PENDING']);
  assert.match(ok(await push(lider)).title, /Violão/);
  denied(await push(musico2));
  denied(await push(B.who.admin));

  assert.equal(ok(await anon.rpc('respond_rsvp', { p_token: token, p_status: 'CONFIRMED' })).ok, true);
  row = await line(admin, mine);
  assert.deepEqual([row.status, row.previous_instrument], ['CONFIRMED', null]);
  denied(await push(lider));

  ok(await lider.update('event_members', `id=eq.${mine}`, { instrument: 'Guitarra' }));
  ok(await musico.rpc('respond_to_event', { p_event_member_id: mine, p_status: 'CONFIRMED' }));
  assert.equal((await line(admin, mine)).previous_instrument, null);

  ok(await lider.rpc('revoke_rsvp_links', { p_event_member_id: mine }));
  assert.equal((await line(admin, mine)).linked_at, null);

  // Culto que já passou: corrigir o registro não pede nova confirmação.
  const old = await A.event({ date: day(-3), status: 'PUBLISHED' }, [[musico, 'Baixo']]);
  ok(await admin.update('event_members', `id=eq.${old.lines[0]}`, { status: 'CONFIRMED' }));
  ok(await admin.update('event_members', `id=eq.${old.lines[0]}`, { instrument: 'Violão' }));
  row = await line(admin, old.lines[0]);
  assert.deepEqual([row.status, row.previous_instrument], ['CONFIRMED', null]);
});
