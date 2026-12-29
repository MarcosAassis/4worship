// Ordem das músicas do culto (arquivo 000900) contra o Supabase LOCAL.
// Uso: node --test supabase/tests/setlist.test.mjs
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildChurch, client, day, denied, fails, ok } from './apoio.mjs';

let A, B, song;

before(async () => {
  [A, B] = await Promise.all([buildChurch('s9a'), buildChurch('s9b')]);
  song = ok(await A.who.admin.select('songs', `&organization_id=eq.${A.id}`))[0].id;
});

const item = (id) => ({ id, song_id: song, assigned_key: 'G' });
const save = (who, eventId, expected, order, added = []) =>
  who.rpc('save_setlist', { p_event_id: eventId, p_expected: expected, p_order: order, p_new: added.map(item) });
const read = async (eventId) =>
  ok(await A.who.admin.select('setlist_songs', `&event_id=eq.${eventId}&order=position,id`));

/** Culto com três músicas, nas posições 1, 2 e 3. */
async function culto() {
  const event = await A.event({ date: day(9), status: 'DRAFT' });
  const [first] = await read(event.id);
  const ids = [first.id, randomUUID(), randomUUID()];
  ok(await save(A.who.lider, event.id, [first.id], ids, ids.slice(1)));
  return { id: event.id, ids };
}

/** A ordem gravada é a esperada, sem posição repetida nem buraco. */
async function assertOrder(eventId, ids) {
  const rows = await read(eventId);
  assert.deepEqual(rows.map((r) => r.id), ids);
  assert.deepEqual(rows.map((r) => r.position), ids.map((_, i) => i + 1));
}

test('duas pessoas reordenam ao mesmo tempo: só a primeira grava', async () => {
  const { id, ids: [a, b, c] } = await culto();
  ok(await save(A.who.admin, id, [a, b, c], [b, a, c]));
  fails(await save(A.who.lider, id, [a, b, c], [a, c, b]), /setlist_changed/);
  await assertOrder(id, [b, a, c]);
});

test('uma acrescenta enquanto a outra reordena', async () => {
  const { id, ids: [a, b, c] } = await culto();
  const d = randomUUID();
  ok(await save(A.who.admin, id, [a, b, c], [a, b, c, d], [d]));
  fails(await save(A.who.lider, id, [a, b, c], [c, b, a]), /setlist_changed/);
  await assertOrder(id, [a, b, c, d]);
});

test('uma remove enquanto a outra reordena', async () => {
  const { id, ids: [a, b, c] } = await culto();
  ok(await save(A.who.admin, id, [a, b, c], [a, c]));
  fails(await save(A.who.lider, id, [a, b, c], [c, b, a]), /setlist_changed/);
  await assertOrder(id, [a, c]);
});

test('chamadas realmente simultâneas: uma entra, a outra é recusada', async () => {
  for (let i = 0; i < 5; i += 1) {
    const { id, ids: [a, b, c] } = await culto();
    const orders = [[c, a, b], [b, c, a]];
    const results = await Promise.all(orders.map((order, n) => save(n ? A.who.lider : A.who.admin, id, [a, b, c], order)));
    const winners = results.map((r, n) => (r.status < 300 ? orders[n] : null)).filter(Boolean);
    assert.equal(winners.length, 1, JSON.stringify(results));
    await assertOrder(id, winners[0]);
  }
});

test('só a liderança da própria igreja; lista inválida não muda nada', async () => {
  const { id, ids: [a, b, c] } = await culto();
  for (const who of [A.who.musico, B.who.admin, client(null)]) {
    denied(await save(who, id, [a, b, c], [c, b, a]));
  }
  fails(await save(A.who.admin, id, [a, b, c], [a, a, b]), /invalid_setlist/);
  fails(await save(A.who.admin, id, [a, b, c], [a, b, randomUUID()]), /invalid_setlist/);
  await assertOrder(id, [a, b, c]);
});
