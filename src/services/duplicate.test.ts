import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, copyChoices, daysBetween, nextCopyDate } from './duplicate';
import type { User, WorshipEvent } from '../types';

test('a cópia cai no mesmo dia da semana e nunca no passado', () => {
  assert.equal(nextCopyDate('2027-01-10', '2027-01-05'), '2027-01-17');
  assert.equal(nextCopyDate('2026-12-06', '2027-01-05'), '2027-01-10');
  assert.equal(nextCopyDate('2027-01-03', '2027-01-10'), '2027-01-10');
});

test('datas atravessam mês e ano', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(daysBetween('2027-01-10', '2027-01-09'), -1);
});

test('copia a equipe com as funções, sem quem saiu', () => {
  const users = [{ id: 'a' }, { id: 'b', removedAt: '2027-01-01' }] as User[];
  const source = {
    members: [
      { userId: 'a', instrument: 'Baixo', status: 'CONFIRMED' },
      { userId: 'a', instrument: 'Violão', status: 'DECLINED' },
      { userId: 'b', instrument: 'Bateria', status: 'PENDING' },
    ],
  } as WorshipEvent;
  assert.deepEqual(copyChoices(source, users), [{ userId: 'a', instruments: ['Baixo', 'Violão'] }]);
});
