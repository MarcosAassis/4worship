import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasStarted, nowIn, todayIn } from './dates';

// 01:30 UTC do dia 10 ainda é dia 9 em São Paulo.
const now = new Date('2030-03-10T01:30:00Z');

test('o dia de hoje segue o fuso da igreja', () => {
  assert.equal(todayIn('America/Sao_Paulo', now), '2030-03-09');
  assert.equal(todayIn('Europe/Lisbon', now), '2030-03-10');
  assert.equal(nowIn('America/Sao_Paulo', now), '2030-03-09 22:30');
});

test('o culto começa no horário do fuso da igreja', () => {
  assert.equal(hasStarted({ date: '2030-03-09', time: '19:00' }, 'America/Sao_Paulo', now), true);
  assert.equal(hasStarted({ date: '2030-03-09', time: '23:00' }, 'America/Sao_Paulo', now), false);
});
