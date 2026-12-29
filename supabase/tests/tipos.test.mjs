// Tipos de ministério (migração 001200). Só o Supabase local.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { buildChurch, client, day, denied, fails, ok, run, signUp, sql } from './apoio.mjs';

const { id: orgId, who } = await buildChurch('tipos');
const { admin, lider, musico } = who;
const org = async () => ok(await admin.select('organizations', `&id=eq.${orgId}`))[0];

test('quem já existe é de música e as escalas são de culto', async () => {
  assert.equal((await org()).type, 'music');
  assert.equal(ok(await admin.rpc('has_ministry_types')), true);
});

test('criar ministério com tipo mantém o administrador e o limite de sempre', async () => {
  const person = await signUp('tipos-novo');
  const id = ok(await person.rpc('create_ministry', { p_name: `Teatro ${run}`, p_type: 'theater' }));
  assert.equal(ok(await person.select('organizations', `&id=eq.${id}`))[0].type, 'theater');
  assert.equal(ok(await person.select('members', `&organization_id=eq.${id}`))[0].role, 'ADMIN');
  fails(await person.rpc('create_ministry', { p_name: `X ${run}`, p_type: 'coral' }), /organizations_type_check/);
  assert.equal(ok(await person.select('organizations')).length, 1, 'tipo inválido não deixa ministério pela metade');
  denied(await client(null).rpc('create_ministry', { p_name: 'X', p_type: 'media' }));
});

test('só o administrador muda o tipo, e só pela função', async () => {
  denied(await admin.update('organizations', `id=eq.${orgId}`, { type: 'media' }));
  denied(await lider.rpc('set_ministry_type', { p_organization_id: orgId, p_type: 'media' }));
  denied(await musico.rpc('set_ministry_type', { p_organization_id: orgId, p_type: 'media' }));
  const stranger = await signUp('tipos-fora');
  denied(await stranger.rpc('set_ministry_type', { p_organization_id: orgId, p_type: 'media' }));
  assert.equal((await org()).type, 'music');
});

test('funções novas entram no cadastro; inventadas não', async () => {
  ok(await admin.update('members', `id=eq.${musico.memberId}`, { instruments: ['Ator/Atriz', 'Coreógrafo', 'Recepção', 'Violão'] }));
  fails(await admin.update('members', `id=eq.${musico.memberId}`, { instruments: ['Infantil'] }), /members_instruments_check/);
});

test('dança: músicas só saem no link quando é apresentação, e nada é apagado', async () => {
  ok(await admin.rpc('set_ministry_type', { p_organization_id: orgId, p_type: 'dance' }));
  const event = ok(await admin.insert('events', { organization_id: orgId, title: 'Mostra', date: day(5), time: '19:00', status: 'PUBLISHED' }))[0];
  assert.equal(event.purpose, 'service');
  const song = ok(await admin.insert('songs', { organization_id: orgId, title: 'Canção Teste', artist: 'A', default_key: 'G' }))[0];
  ok(await admin.insert('setlist_songs', { organization_id: orgId, event_id: event.id, song_id: song.id, assigned_key: 'G' }));
  const member = ok(await admin.insert('event_members', { organization_id: orgId, event_id: event.id, member_id: musico.memberId, instrument: 'Coreógrafo' }))[0];
  const token = ok(await admin.rpc('create_rsvp_link', { p_event_member_id: member.id }));
  const view = async () => ok(await client(null).rpc('view_rsvp', { p_token: token }));

  let invite = await view();
  assert.equal(invite.ministry_type, 'dance');
  assert.equal(invite.event.purpose, 'service');
  assert.deepEqual(invite.setlist, []);
  ok(await admin.update('events', `id=eq.${event.id}`, { purpose: 'presentation' }));
  invite = await view();
  assert.equal(invite.setlist.length, 1);
  ok(await admin.rpc('set_ministry_type', { p_organization_id: orgId, p_type: 'other' }));
  assert.deepEqual((await view()).setlist, []);
  assert.equal(ok(await admin.select('setlist_songs', `&event_id=eq.${event.id}`)).length, 1);
});

test('pode rodar de novo sem perder nada', async () => {
  const before = await org();
  const file = readFileSync(new URL('../migrations/20261228001200_tipos_de_ministerio.sql', import.meta.url));
  execFileSync('docker', ['exec', '-i', 'supabase_db_4worship', 'psql', '-U', 'postgres', '-d', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'], { input: file, stdio: ['pipe', 'ignore', 'pipe'] });
  assert.deepEqual(await org(), before);
  assert.equal(sql("select count(*) from pg_proc where proname = 'view_rsvp'"), '1');
});
