import { PERIODS, PLANS, priceText, savingPercent } from '../config/legal';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { diffEvent, rehearsalChanged, setlistOrderChange } from './diff';
import { planImport } from './importData';
import type { User, WorshipEvent } from '../types';

const seed = JSON.parse(readFileSync(new URL('../../data/dados-iniciais.json', import.meta.url), 'utf8'));
let n = 0;
const id = () => `id-${(n += 1)}`;
const member = seed.events[0].members[0].user as User;
const existing = { organizationId: 'org', songs: [], events: [], users: [{ ...member, id: 'm1' }] };

test('importa músicas e só escala quem está na equipe', () => {
  const plan = planImport(seed, existing, id);
  assert.equal(plan.songs.length, seed.songs.length);
  assert.equal(plan.events.length, seed.events.length);
  assert.ok(plan.events.every((e) => e.members.every((m) => m.userId === 'm1')));
  assert.ok(plan.skipped.some((line) => line.includes('não estarem na equipe')));
});

test('importar de novo não duplica', () => {
  const first = planImport(seed, existing, id);
  const again = planImport(seed, { ...existing, songs: first.songs, events: first.events }, id);
  assert.equal(again.songs.length, 0);
  assert.equal(again.events.length, 0);
});

test('ignora cifra e letra e descarta link fora do Cifra Club', () => {
  const plan = planImport(
    { songs: [{ title: 'T', artist: 'A', defaultKey: 'G', chords: 'x', lyrics: 'y', cifraClubUrl: 'https://exemplo.com' }], events: [] },
    existing,
    id,
  );
  assert.equal(plan.songs[0].cifraClubUrl, undefined);
  assert.ok(!('chords' in plan.songs[0]) && !('lyrics' in plan.songs[0]));
});

test('pula só a escala com data que não existe e diz qual', () => {
  const event = { time: '19:00', members: [], setlist: [] };
  const plan = planImport(
    { songs: [], events: [{ ...event, title: 'Ruim', date: '2027-02-31' }, { ...event, title: 'Boa', date: '2027-02-28' }] },
    existing,
    id,
  );
  assert.deepEqual(plan.events.map((e) => e.title), ['Boa']);
  assert.ok(plan.skipped[0].includes('Ruim'));
});

test('grava só o que mudou na escala', () => {
  const prev = planImport(seed, existing, id).events[0] as WorshipEvent;
  const changes = diffEvent(prev, { ...prev, title: 'Outro', location: prev.location });
  assert.deepEqual(changes.event, { title: 'Outro' });
  assert.equal(changes.members.changed.length, 0);
  assert.equal(diffEvent(prev, { ...prev, title: '  ' }).event, null);
});

test('economia por período, arredondada para baixo', () => {
  const [free, ...paid] = PLANS;
  assert.deepEqual(
    paid.map((plan) => PERIODS.map((period) => savingPercent(plan, period.id))),
    [[0, 8, 12, 16], [0, 8, 12, 16]],
  );
  assert.equal(savingPercent(free, 'yearly'), 0);
  assert.equal(priceText(paid[0], 'yearly'), 'R$ 199,00 por ano');
});

test('ordem do culto: só manda a lista quando entra, sai ou muda de lugar', () => {
  const event = planImport(seed, existing, id).events[0] as WorshipEvent;
  const [a, b] = event.setlist;
  assert.equal(setlistOrderChange(event, { ...event, setlist: [{ ...a, assignedKey: 'A' }, ...event.setlist.slice(1)] }), null);
  const change = setlistOrderChange({ ...event, setlist: [a] }, { ...event, setlist: [b, a] })!;
  assert.deepEqual(change.expected, [a.id]);
  assert.deepEqual(change.order, [b.id, a.id]);
  assert.deepEqual(change.added.map((row) => [row.id, row.song_id]), [[b.id, b.songId]]);
  assert.ok(!('position' in change.added[0]));
});

test('aviso de ensaio: só quando muda numa escala já publicada', () => {
  const base = { status: 'PUBLISHED', title: 'T', date: '2030-01-06', time: '19:00', members: [], setlist: [],
    rehearsalDate: '', rehearsalTime: '', rehearsalLocation: '' } as unknown as WorshipEvent;
  const added = { ...base, rehearsalDate: '2030-01-05' };
  assert.ok(rehearsalChanged(base, added));
  assert.ok(rehearsalChanged(added, { ...added, rehearsalTime: '20:00' }));
  assert.ok(rehearsalChanged(added, base));
  assert.ok(!rehearsalChanged(base, { ...base, title: 'Outro' }));
  // Horário sem dia não é ensaio.
  assert.ok(!rehearsalChanged(base, { ...base, rehearsalTime: '20:00' }));
  assert.ok(!rehearsalChanged({ ...base, status: 'DRAFT' }, added));
  assert.ok(!rehearsalChanged(base, { ...added, status: 'DRAFT' }));
});
