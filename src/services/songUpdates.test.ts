import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applySongToEvents, todayIso } from './songUpdates';
import { Song, WorshipEvent } from '../types';

const song: Song = { id: 's1', title: 'Antigo', artist: 'A', defaultKey: 'G', tags: [], organizationId: 'o', updatedAt: '' };
const event = (id: string, date: string) =>
  ({ id, date, setlist: [{ id: `i_${id}`, songId: 's1', song, assignedKey: 'Em', order: 1 }] }) as unknown as WorshipEvent;

test('atualiza escalas de hoje em diante, mantém o tom do culto e não mexe nas passadas', () => {
  const edited = { ...song, title: 'Novo', defaultKey: 'Am' };
  const [past, today, future] = applySongToEvents(
    [event('p', '2026-01-09'), event('t', '2026-01-10'), event('f', '2026-02-01')],
    edited,
    '2026-01-10',
  );
  assert.equal(past.setlist[0].song.title, 'Antigo');
  assert.equal(today.setlist[0].song.title, 'Novo');
  assert.equal(future.setlist[0].song.title, 'Novo');
  assert.equal(future.setlist[0].assignedKey, 'Em');
});

test('a data de hoje usa o fuso local', () => {
  assert.equal(todayIso(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
});
