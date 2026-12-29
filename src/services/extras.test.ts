import test from 'node:test';
import assert from 'node:assert/strict';
import { birthdayLabel, birthdaysIn, daysInMonth } from './birthdays';
import { addTap, clampBpm, dueBeats, tapBpm } from './metronome';
import { cropSquare, groupsMissing } from './photo';
import type { User } from '../types';

const person = (name: string, day: number, month: number, removedAt?: string) =>
  ({ name, birthday: { day, month }, removedAt }) as User;

test('aniversariantes do mês, por dia e nome, sem quem excluiu a conta', () => {
  const users = [person('Bia', 9, 3), person('Ana', 9, 3), person('Caio', 1, 3), person('Davi', 2, 4), person('Eva', 1, 3, 'x')];
  assert.deepEqual(birthdaysIn(users, 3).map((u) => u.name), ['Caio', 'Ana', 'Bia']);
  assert.equal(daysInMonth(2), 29);
  assert.equal(daysInMonth(4), 30);
  assert.equal(birthdayLabel({ day: 29, month: 2 }), '29 de fevereiro');
});

test('toque de andamento: média dos intervalos, recomeça depois de uma pausa', () => {
  let taps: number[] = [];
  for (const at of [0, 500, 1000, 1500]) taps = addTap(taps, at);
  assert.equal(tapBpm(taps), 120);
  assert.equal(tapBpm(addTap(taps, 9000)), undefined);
  assert.equal(clampBpm(999), 240);
  assert.equal(clampBpm(Number.NaN), 30);
});

test('metrônomo agenda sem acumular erro e não dispara batidas atrasadas de uma vez', () => {
  const first = dueBeats({ time: 0, beat: 0 }, 0, 2, 120, 3);
  assert.deepEqual(first.due.map((b) => [b.time, b.beat]), [[0, 0], [0.5, 1], [1, 2], [1.5, 0]]);
  const late = dueBeats(first.next, 60, 0.1, 120, 3);
  assert.deepEqual(late.due, [{ time: 60, beat: 1 }]);
});

test('foto: quadrado central, sem ampliar', () => {
  assert.deepEqual(cropSquare(4000, 3000), { x: 500, y: 0, side: 3000, size: 512 });
  assert.deepEqual(cropSquare(100, 300), { x: 0, y: 100, side: 100, size: 100 });
});

test('foto e aniversário: completa só os grupos sem nada, e não onde o administrador removeu', () => {
  assert.deepEqual(groupsMissing(['a', 'b', 'c'], ['a'], ['c']), ['b']);
  assert.deepEqual(groupsMissing(['a', 'b'], [], []), []);
});
