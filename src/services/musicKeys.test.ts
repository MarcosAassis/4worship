import { cifraClubLink, keyFromCifraLink } from './cifraClub';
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

test('o link salvo do Cifra Club abre no tom escolhido', () => {
  const song = { artist: 'A', title: 'B', cifraClubUrl: 'https://www.cifraclub.com.br/a/b/' };
  assert.equal(cifraClubLink(song, 'A'), 'https://www.cifraclub.com.br/a/b/?capo=0&keyShape=0#key=0');
  assert.equal(cifraClubLink(song, 'G'), 'https://www.cifraclub.com.br/a/b/?capo=0&keyShape=10#key=10');
  assert.equal(cifraClubLink(song, 'C#m'), 'https://www.cifraclub.com.br/a/b/?capo=0&keyShape=4#key=4');
  assert.equal(cifraClubLink({ ...song, cifraClubUrl: song.cifraClubUrl + '?keyShape=5#key=2' }, 'Bb'), 'https://www.cifraclub.com.br/a/b/?capo=0&keyShape=1#key=1');
  assert.equal(cifraClubLink(song), song.cifraClubUrl);
  assert.equal(cifraClubLink(song, 'x'), song.cifraClubUrl);
  assert.ok(!cifraClubLink({ artist: 'A', title: 'B' }, 'G').includes('key='));
  assert.ok(!cifraClubLink({ artist: 'A', title: 'B' }, 'G').includes('keyShape'));
});

test('link de pesquisa salvo não ganha tom; link colado com #key preenche o tom', () => {
  const search = 'https://www.cifraclub.com.br/?q=A%20B';
  assert.equal(cifraClubLink({ artist: 'A', title: 'B', cifraClubUrl: search }, 'G'), search);
  assert.equal(keyFromCifraLink('https://www.cifraclub.com.br/a/b/#key=10'), 'G');
  assert.equal(keyFromCifraLink('https://www.cifraclub.com.br/a/b/?capo=0&keyShape=3#key=3'), 'C');
  assert.equal(keyFromCifraLink('https://www.cifraclub.com.br/a/b/'), undefined);
  assert.equal(keyFromCifraLink('https://www.cifraclub.com.br/a/b/#key=12'), undefined);
  assert.equal(keyFromCifraLink('https://exemplo.com/a/#key=2'), undefined);
});
