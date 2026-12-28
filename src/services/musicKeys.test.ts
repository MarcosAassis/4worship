import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAJOR_KEYS, MINOR_KEYS, canonicalKey, formatKey, relativeKey } from './musicKeys';

test('mostra a relativa de tons maiores e menores', () => {
  assert.equal(formatKey('G'), 'G (relativa: Em)');
  assert.equal(formatKey('Am'), 'Am (relativa: C)');
});

test('toda relativa leva de volta ao tom de origem', () => {
  for (const key of [...MAJOR_KEYS, ...MINOR_KEYS]) {
    assert.equal(relativeKey(relativeKey(key)!), key);
  }
});

test('nomes enarmônicos já salvos são reconhecidos sem mudar o texto', () => {
  assert.equal(formatKey('C#'), 'C# (relativa: Bbm)');
  assert.equal(canonicalKey('Gb'), 'F#');
  assert.equal(canonicalKey('Abm'), 'G#m');
});

test('tom desconhecido aparece sem relativa', () => {
  assert.equal(formatKey('Em7'), 'Em7');
});
