// Músico não vê escala em rascunho (migração 001900). Só o Supabase local.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { buildChurch, client, day, denied, fails, nothing, ok, run, sql } from './apoio.mjs';

const migrate = () => execFileSync('docker', ['exec', '-i', 'supabase_db_4worship', 'psql', '-U', 'postgres', '-d', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'],
  { input: readFileSync(new URL('../migrations/20261228001900_rascunho_oculto.sql', import.meta.url)), stdio: ['pipe', 'ignore', 'pipe'] });
migrate();

const SECRET = 'segredo-somente-de-teste-local-0123456789';
sql(`select private.set_push_secret('${SECRET}')`);

const { id: orgId, who, event } = await buildChurch('rascunho');
const { admin, lider, musico, musico2, musico3 } = who;
const rows = async (person, table, query) => ok(await person.select(table, query));
const count = async (person, id) => ({
  events: (await rows(person, 'events', `&id=eq.${id}`)).length,
  team: (await rows(person, 'event_members', `&event_id=eq.${id}`)).length,
  songs: (await rows(person, 'setlist_songs', `&event_id=eq.${id}`)).length,
});
const none = { events: 0, team: 0, songs: 0 };
const full = { events: 1, team: 2, songs: 1 };
const team = [[musico, 'Baixo'], [musico2, 'Bateria']];

test('rascunho: só a liderança vê a escala, a equipe e as músicas', async () => {
  const draft = await event({ date: day(9), status: 'DRAFT' }, team);
  for (const person of [admin, lider]) assert.deepEqual(await count(person, draft.id), full);
  for (const person of [musico, musico2, musico3, client(null)]) {
    if (person.token) assert.deepEqual(await count(person, draft.id), none);
    else denied(await person.select('events', `&id=eq.${draft.id}`));
  }
  // Pela relação de outra tabela também não.
  const [own_] = ok(await musico.select('members', `,event_members(id,event_id)&id=eq.${musico.memberId}`));
  assert.ok(!own_.event_members.some((line) => line.event_id === draft.id));
  // Gravar também não: nem responder, nem mexer na ordem.
  fails(await musico.rpc('respond_to_event', { p_event_member_id: draft.lines[0], p_status: 'CONFIRMED' }), /not_published/);
  denied(await musico.rpc('save_setlist', { p_event_id: draft.id, p_expected: [], p_order: [], p_new: [] }));
  nothing(await musico.update('events', `id=eq.${draft.id}`, { title: 'x' }));
  nothing(await musico.remove('event_members', `event_id=eq.${draft.id}`));
  assert.deepEqual(await count(admin, draft.id), full);
  // Líder que está na própria escala em rascunho continua podendo responder.
  const own = await event({ date: day(10), status: 'DRAFT' }, [[lider, 'Violão']]);
  ok(await lider.rpc('respond_to_event', { p_event_member_id: own.lines[0], p_status: 'CONFIRMED' }));
});

test('voltar para rascunho: some para o músico e volta igual ao publicar', async () => {
  const culto = await event({ date: day(8), status: 'PUBLISHED' }, team);
  assert.deepEqual(await count(musico, culto.id), full);
  ok(await musico.rpc('respond_to_event', { p_event_member_id: culto.lines[0], p_status: 'DECLINED', p_reason: 'Viagem' }));
  const sub = ok(await musico2.rpc('request_substitution', { p_event_member_id: culto.lines[1], p_substitute_member_id: musico3.memberId, p_reason: 'Prova' }));
  const token = ok(await admin.rpc('create_rsvp_link', { p_event_member_id: culto.lines[0] }));
  const seen = async (person) => ({
    private: (await rows(person, 'roster_private', `&event_member_id=eq.${culto.lines[0]}`)).length,
    sub: (await rows(person, 'substitutions', `&id=eq.${sub}`)).length,
    reason: (await rows(person, 'substitution_reasons', `&substitution_id=eq.${sub}`)).length,
  });
  assert.equal((await seen(musico)).private, 1);
  assert.deepEqual(await seen(musico2), { private: 0, sub: 1, reason: 1 });
  assert.equal((await seen(musico3)).sub, 1);

  ok(await lider.rpc('unpublish_event', { p_event_id: culto.id }));
  for (const person of [musico, musico2, musico3]) {
    assert.deepEqual(await count(person, culto.id), none);
    assert.deepEqual(await seen(person), { private: 0, sub: 0, reason: 0 });
  }
  assert.deepEqual(await seen(admin), { private: 1, sub: 1, reason: 1 });
  fails(await musico.rpc('respond_to_event', { p_event_member_id: culto.lines[0], p_status: 'CONFIRMED' }), /not_published/);
  fails(await musico3.rpc('respond_substitution', { p_substitution_id: sub, p_accept: true }), /not_published/);
  fails(await musico2.rpc('request_substitution', { p_event_member_id: culto.lines[1], p_substitute_member_id: lider.memberId }), /not_published/);
  assert.equal(ok(await client(null).rpc('view_rsvp', { p_token: token })).ok, false);
  assert.equal(ok(await client(null).rpc('respond_rsvp', { p_token: token, p_status: 'CONFIRMED' })).ok, false);

  // O pedido de aviso de um rascunho não leva o título ao aparelho de músico.
  const endpoint = (name) => `https://fcm.googleapis.com/fcm/send/${name}-${run}`;
  for (const [name, person] of [['rasc-musico3', musico3], ['rasc-admin', admin]]) {
    ok(await person.rpc('save_push_subscription', { p_endpoint: endpoint(name), p_p256dh: 'B'.repeat(87), p_auth: 'a'.repeat(22) }));
  }
  const push = async () => ok(await musico2.rpc('push_targets', { p_secret: SECRET, p_kind: 'substitution_requested', p_id: sub })).targets.length;
  assert.equal(await push(), 0);

  // Nada se perdeu.
  ok(await lider.update('events', `id=eq.${culto.id}`, { status: 'PUBLISHED' }));
  assert.equal(await push(), 1);
  assert.deepEqual(await count(musico, culto.id), full);
  assert.deepEqual(await seen(musico2), { private: 0, sub: 1, reason: 1 });
  assert.equal((await rows(musico, 'event_members', `&id=eq.${culto.lines[0]}`))[0].status, 'DECLINED');
  ok(await musico3.rpc('respond_substitution', { p_substitution_id: sub, p_accept: true }));
});

test('indisponibilidade e saída do ministério seguem funcionando com rascunho no meio', async () => {
  const draft = await event({ date: day(11), status: 'DRAFT' }, [[musico3, 'Baixo']]);
  ok(await musico3.insert('unavailability', { organization_id: orgId, member_id: musico3.memberId, date: day(11) }));
  assert.equal((await rows(musico3, 'unavailability', `&member_id=eq.${musico3.memberId}`)).length, 1);
  ok(await musico3.rpc('leave_organization', { p_organization_id: orgId }));
  assert.deepEqual(await count(admin, draft.id), { events: 1, team: 0, songs: 1 });
});

test('pode rodar de novo', () => {
  migrate();
  assert.equal(sql("select count(*) from pg_policies where schemaname = 'public' and tablename in ('events', 'event_members', 'setlist_songs')"), '12');
});
