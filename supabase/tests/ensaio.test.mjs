// Ensaio da escala (migração 001600). Só o Supabase local.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { buildChurch, client, day, denied, fails, ok, signUp, sql } from './apoio.mjs';

const { id: orgId, who } = await buildChurch('ensaio');
const { admin, lider, musico } = who;
const base = { organization_id: orgId, title: 'Culto', date: day(8), time: '19:00', status: 'PUBLISHED' };
const event = ok(await lider.insert('events', { ...base, rehearsal_date: day(5), rehearsal_time: '20:00', rehearsal_location: 'Sala 2' }))[0];
const line = ok(await admin.insert('event_members', { organization_id: orgId, event_id: event.id, member_id: musico.memberId, instrument: 'Violão' }))[0];

test('o app sabe que há ensaio e o músico lê', async () => {
  assert.equal(ok(await musico.rpc('has_rehearsal')), true);
  denied(await client(null).rpc('has_rehearsal'));
  assert.equal(ok(await musico.select('events', `&id=eq.${event.id}`))[0].rehearsal_time, '20:00:00');
});

test('horário ou local sem dia e local longo são recusados', async () => {
  for (const bad of [{ rehearsal_time: '20:00' }, { rehearsal_location: 'Sala' }, { rehearsal_date: day(5), rehearsal_location: 'x'.repeat(121) }]) {
    fails(await lider.insert('events', { ...base, ...bad }), /events_rehearsal_check/);
  }
  fails(await lider.update('events', `id=eq.${event.id}`, { rehearsal_date: null }), /events_rehearsal_check/);
  // Depois do culto é aceito (o app só avisa).
  ok(await lider.update('events', `id=eq.${event.id}`, { rehearsal_date: day(9) }));
});

test('mudar ou remover o ensaio não mexe na confirmação; só a liderança muda', async () => {
  ok(await musico.rpc('respond_to_event', { p_event_member_id: line.id, p_status: 'CONFIRMED', p_reason: null }));
  const mine = await musico.update('events', `id=eq.${event.id}`, { rehearsal_time: '08:00' });
  assert.ok(mine.status >= 400 || mine.body.length === 0);
  const stranger = await signUp('ensaio-fora');
  assert.deepEqual(ok(await stranger.select('events', `&id=eq.${event.id}`)), []);
  const read = async () => ok(await admin.select('event_members', `&id=eq.${line.id}`))[0];
  const before = await read();
  ok(await lider.update('events', `id=eq.${event.id}`, { rehearsal_date: day(6), rehearsal_time: '18:30' }));
  assert.deepEqual(await read(), before);

  const token = ok(await admin.rpc('create_rsvp_link', { p_event_member_id: line.id }));
  const view = async () => ok(await client(null).rpc('view_rsvp', { p_token: token }));
  let invite = await view();
  assert.equal(invite.event.rehearsal_date, day(6));
  assert.equal(invite.event.rehearsal_time, '18:30');
  assert.equal(invite.event.rehearsal_location, 'Sala 2');
  assert.equal(invite.event.time, '19:00');
  assert.equal(invite.ministry_type, 'music');

  ok(await lider.update('events', `id=eq.${event.id}`, { rehearsal_date: null, rehearsal_time: null, rehearsal_location: null }));
  invite = await view();
  assert.equal(invite.event.rehearsal_date, null);
  assert.equal((await read()).status, 'CONFIRMED');
});

test('pode rodar de novo, sem duplicar a página do link', () => {
  const file = readFileSync(new URL('../migrations/20261228001600_ensaio_da_escala.sql', import.meta.url));
  execFileSync('docker', ['exec', '-i', 'supabase_db_4worship', 'psql', '-U', 'postgres', '-d', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'], { input: file, stdio: ['pipe', 'ignore', 'pipe'] });
  assert.equal(sql("select count(*) from pg_proc where proname = 'view_rsvp'"), '1');
});
