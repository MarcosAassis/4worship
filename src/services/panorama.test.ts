import assert from 'node:assert/strict';
import test from 'node:test';
import type { InstrumentType, WorshipEvent } from '../types';
import { gridColumns, gridRows, nextColumn, periodRange } from './panorama';

test('grade: mostra as futuras em ordem, abre na próxima e junta as funções', () => {
  const event = (id: string, date: string, instrument: InstrumentType, userId = 'a') =>
    ({ id, date, time: '18:00', status: 'DRAFT', leaderId: '', members: [{ userId, instrument, status: 'PENDING' }] }) as unknown as WorshipEvent;
  const columns = gridColumns([event('futura', '2027-03-01', 'Bateria'), event('velha', '2026-01-01', 'Baixo'), event('passada', '2026-12-20', 'Violão', 'b')], '2026-12-31');
  assert.deepEqual(columns.map((e) => e.id), ['passada', 'futura']);
  assert.equal(nextColumn(columns, '2026-12-31'), 1);
  assert.deepEqual(gridRows(columns), ['Violão', 'Bateria']);
  assert.deepEqual(gridColumns(columns, '2026-12-31', 'b').map((e) => e.id), ['passada']);
  assert.deepEqual(periodRange(0, '2026-12-31'), { from: '2026-12-31', to: '9999-12-31' });
});
