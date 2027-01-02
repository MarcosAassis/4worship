import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorshipEvent } from '../types';
import { hasEdits, mergeEdit } from './mergeEdit';

const line = (id: string, userId: string, status = 'PENDING') => ({ id, userId, instrument: 'Violão', status });
const event = (extra: object) =>
  ({ id: 'e', title: 'Culto', location: 'Templo', members: [line('1', 'a'), line('2', 'b')], setlist: [], ...extra }) as unknown as WorshipEvent;

test('edição: aplica só o que foi mudado, sem desfazer o que chegou no meio', () => {
  const base = event({});
  const draft = event({ title: 'Vigília', members: [line('1', 'a'), line('3', 'c')] });
  const current = event({ location: 'Salão', members: [line('1', 'a', 'CONFIRMED'), line('2', 'b'), line('4', 'd')] });
  const result = mergeEdit(base, draft, current);
  assert.deepEqual([result.title, result.location], ['Vigília', 'Salão']);
  assert.deepEqual(result.members.map((m) => `${m.id}:${m.status}`), ['1:CONFIRMED', '4:PENDING', '3:PENDING']);
  assert.equal(hasEdits(base, event({})), false);
  assert.equal(hasEdits(base, draft), true);
});
