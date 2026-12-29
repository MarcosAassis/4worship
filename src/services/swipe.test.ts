import { test } from 'node:test';
import assert from 'node:assert/strict';
import { swipeDirection } from './swipe';

test('arrasto para o lado abre ou fecha; rolagem e toque não', () => {
  const from = { x: 100, y: 300 };
  assert.equal(swipeDirection(from, { x: 220, y: 320 }), 'right');
  assert.equal(swipeDirection(from, { x: 10, y: 290 }), 'left');
  assert.equal(swipeDirection(from, { x: 130, y: 300 }), null);
  assert.equal(swipeDirection(from, { x: 190, y: 420 }), null);
});
