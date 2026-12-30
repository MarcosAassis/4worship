// Uma confirmação por pessoa (migração 001800). Só o Supabase local.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { buildChurch, client, day, denied, ok, sql } from './apoio.mjs';

// Outros testes rodam migrações antigas de novo; esta volta antes de começar (e confere que pode repetir).
const migrate = () => execFileSync('docker', ['exec', '-i', 'supabase_db_4worship', 'psql', '-U', 'postgres', '-d', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'],
  { input: readFileSync(new URL('../migrations/20261228001800_confirmacao_por_pessoa.sql', import.meta.url)), stdio: ['pipe', 'ignore', 'pipe'] });
migrate();

const { who, event } = await buildChurch('confirmacao');
const { admin, musico, musico2 } = who;
const escala = () => event({ date: day(8), status: 'PUBLISHED' }, [[musico, 'Baixo'], [musico, 'Vocal Líder'], [musico2, 'Bateria']]);
const read = async (id) => ok(await admin.select('event_members', `&event_id=eq.${id}&order=instrument`));
const states = async (id) => (await read(id)).map((l) => [l.instrument, l.status]);

test('o músico responde uma vez e vale para as duas funções, sem tocar nos outros', async () => {
  const culto = await escala();
  denied(await musico2.rpc('respond_to_event', { p_event_member_id: culto.lines[0], p_status: 'CONFIRMED' }));
  ok(await musico.rpc('respond_to_event', { p_event_member_id: culto.lines[0], p_status: 'CONFIRMED' }));
  assert.deepEqual(await states(culto.id), [['Baixo', 'CONFIRMED'], ['Bateria', 'PENDING'], ['Vocal Líder', 'CONFIRMED']]);
  ok(await musico.rpc('respond_to_event', { p_event_member_id: culto.lines[1], p_status: 'DECLINED', p_reason: 'Viagem' }));
  assert.deepEqual(await states(culto.id), [['Baixo', 'DECLINED'], ['Bateria', 'PENDING'], ['Vocal Líder', 'DECLINED']]);
});

test('o link mostra as duas funções, confirma as duas e passa para a que ficar', async () => {
  const culto = await escala();
  const token = ok(await admin.rpc('create_rsvp_link', { p_event_member_id: culto.lines[0] }));
  const view = async () => ok(await client(null).rpc('view_rsvp', { p_token: token }));
  assert.equal((await view()).instrument, 'Baixo, Vocal Líder');
  assert.equal((await view()).status, 'PENDING');
  ok(await client(null).rpc('respond_rsvp', { p_token: token, p_status: 'CONFIRMED' }));
  assert.equal((await view()).status, 'CONFIRMED');
  assert.deepEqual(await states(culto.id), [['Baixo', 'CONFIRMED'], ['Bateria', 'PENDING'], ['Vocal Líder', 'CONFIRMED']]);

  // Mudança de função: a pessoa inteira volta a pendente na página.
  ok(await admin.update('event_members', `id=eq.${culto.lines[1]}`, { instrument: 'Teclado' }));
  const invite = await view();
  assert.equal(invite.status, 'PENDING');
  assert.equal(invite.instrument, 'Baixo, Teclado');
  assert.equal(invite.previous_instrument, 'Baixo, Vocal Líder');

  ok(await admin.remove('event_members', `id=eq.${culto.lines[0]}`));
  assert.equal((await view()).instrument, 'Teclado');
  ok(await admin.remove('event_members', `id=eq.${culto.lines[1]}`));
  assert.equal((await view()).ok, false);
});

test('excluir a escala inteira não esbarra no gatilho do link', async () => {
  const culto = await escala();
  ok(await admin.rpc('create_rsvp_link', { p_event_member_id: culto.lines[0] }));
  ok(await admin.remove('setlist_songs', `event_id=eq.${culto.id}`));
  ok(await admin.remove('events', `id=eq.${culto.id}`));
  assert.equal(ok(await admin.select('event_members', `&event_id=eq.${culto.id}`)).length, 0);
});

test('pode rodar de novo', () => {
  migrate();
  assert.equal(sql("select count(*) from pg_proc where proname in ('view_rsvp', 'respond_rsvp', 'respond_to_event')"), '3');
});
