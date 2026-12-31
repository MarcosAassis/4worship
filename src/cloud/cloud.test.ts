import { PERIODS, PLANS, priceText, savingPercent } from '../config/legal';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { diffEvent, rehearsalChanged, setlistOrderChange } from './diff';
import { planImport } from './importData';
import type { User, WorshipEvent } from '../types';
import { churchInviteLink, takeChurchInvite } from '../services/inviteCode';
import { POOL, allSeats, keepSeats, toggleSeat, approvalText, maxGrant, planMove, runChanges, undoChanges, type SeatChange } from './churchSeats';
import { canEditSetlist, canEditSongs } from '../services/permissions';
import { visibleEvents } from '../services/roster';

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

const seatsChurch = {
  available: 2,
  organizations: [
    { id: 'a', seats: 5, used: 3 },
    { id: 'b', seats: null, used: 4 },
    { id: 'c', seats: 1, used: 2 },
  ],
};

test('mover vagas respeita o que está em uso', () => {
  assert.deepEqual(planMove(seatsChurch, 'a', 'b', 2), [
    { id: 'a', from: 5, to: 3 },
    { id: 'b', from: null, to: 6 },
  ]);
  // Acima do número fixo: a vaga nova conta a partir do que está em uso.
  assert.deepEqual(planMove(seatsChurch, POOL, 'c', 1), [{ id: 'c', from: 1, to: 3 }]);
  assert.deepEqual(planMove(seatsChurch, 'a', POOL, 1), [{ id: 'a', from: 5, to: 4 }]);
  assert.throws(() => planMove(seatsChurch, 'a', POOL, 3), /seats_changed/);
  assert.throws(() => planMove(seatsChurch, 'b', POOL, 1), /seats_changed/);
  assert.throws(() => planMove(seatsChurch, POOL, 'a', 3), /seats_changed/);
});

test('desfazer só quando ninguém mexeu depois', () => {
  assert.deepEqual(undoChanges(seatsChurch, [{ id: 'a', from: 6, to: 5 }]), [{ id: 'a', from: 5, to: 6 }]);
  assert.throws(() => undoChanges(seatsChurch, [{ id: 'a', from: 6, to: 4 }]), /seats_changed/);
});

test('reduz antes de aumentar e restaura se a segunda falhar', async () => {
  const changes: SeatChange[] = [
    { id: 'b', from: null, to: 6 },
    { id: 'a', from: 5, to: 3 },
  ];
  const calls: [string, number | null][] = [];
  await assert.rejects(
    runChanges(changes, async (id, seats) => {
      calls.push([id, seats]);
      if (id === 'b') throw new Error('seats_exceed_capacity');
    }),
    /seats_exceed_capacity/,
  );
  assert.deepEqual(calls, [['a', 3], ['b', 6], ['a', 5]]);
  let count = 0;
  await assert.rejects(
    runChanges(changes, async () => {
      if ((count += 1) > 1) throw new Error('x');
    }),
    /seats_half_moved/,
  );
});

test('link de convite da igreja: sai da barra de endereço e não mexe no resto', () => {
  const link = churchInviteLink('abcd-2345-ef67', 'https://app.example.com/');
  assert.equal(link, 'https://app.example.com/#igreja=ABCD2345EF67');
  assert.deepEqual(takeChurchInvite(link), { code: 'ABCD2345EF67', clean: '/' });
  assert.deepEqual(takeChurchInvite('https://app.example.com/?eventId=1#igreja=ab-12'), { code: 'AB12', clean: '/?eventId=1' });
  assert.deepEqual(takeChurchInvite('https://app.example.com/?codigo=ABC#x'), { code: '', clean: '/?codigo=ABC#x' });
});

test('pedido de vagas: aprova no máximo o pedido e o que está livre', () => {
  assert.equal(maxGrant(5, 8), 5);
  assert.equal(maxGrant(5, 2), 2);
  assert.equal(maxGrant(5, 0), 0);
  assert.equal(maxGrant(5, null), 5);
});

test('aprovação diz com quantas vagas o ministério fica e avisa quando passa a poder menos', () => {
  assert.match(approvalText('Teatro', { seats: 5, used: 2 }, 3, 6), /passa a ter 8 vagas fixas\.$/);
  assert.match(approvalText('Teatro', { seats: null, used: 4 }, 1, 6), /passa a ter 5 vagas fixas[\s\S]*pode chegar a 10/);
  assert.doesNotMatch(approvalText('Teatro', { seats: null, used: 4 }, 6, 6), /Atenção/);
});

test('seleção de vagas: um lado por vez, todas de uma vez e sem sobras', () => {
  const one = toggleSeat(null, POOL, 2);
  assert.deepEqual(one, { from: POOL, picked: [2] });
  assert.deepEqual(toggleSeat(one, POOL, 0), { from: POOL, picked: [2, 0] });
  assert.equal(toggleSeat(one, POOL, 2), null);
  assert.deepEqual(toggleSeat(one, 'a', 1), { from: 'a', picked: [1] });
  assert.equal(allSeats(POOL, 37)?.picked.length, 37);
  assert.equal(allSeats(POOL, 0), null);
  assert.deepEqual(keepSeats({ from: 'a', picked: [0, 5] }, () => 2), { from: 'a', picked: [0] });
  assert.equal(keepSeats({ from: 'a', picked: [3] }, () => 2), null);
});

test('músicas: ministro do dia e ministro do dia a qualquer hora, permissões antes do culto', () => {
  const me = { id: 'm1', role: 'MUSICIAN' as const };
  const other = { id: 'm2', role: 'MUSICIAN' as const };
  const before = new Date('2027-01-01T12:00:00Z');
  const after = new Date('2027-01-04T12:00:00Z');
  const event = { status: 'DRAFT' as const, date: '2027-01-03', time: '18:00', leaderId: 'm1' };
  const published = { ...event, status: 'PUBLISHED' as const };
  const can = (e: Parameters<typeof canEditSetlist>[0], who: typeof me, perms: Parameters<typeof canEditSetlist>[2], now = before) =>
    canEditSetlist(e, who, perms, 'America/Sao_Paulo', now);
  assert.equal(can(event, me, {}), true);
  assert.equal(can(event, me, null), false);
  assert.equal(can(published, me, {}, after), true);
  assert.equal(can({ ...event, status: 'COMPLETED' }, me, {}), true);
  assert.equal(can(published, other, { m2: { songs: false, setlist: true } }, after), false);
  assert.equal(can(published, other, {}), false);
  assert.equal(can(published, other, { m2: { songs: false, setlist: true } }), true);
  assert.equal(can(event, other, { m2: { songs: false, setlist: true } }), false);
  assert.equal(canEditSetlist(published, { id: 'x', role: 'ADMIN' }, null, 'America/Sao_Paulo', after), true);
  assert.equal(canEditSongs(other, { m2: { songs: true, setlist: false } }), true);
  assert.equal(canEditSongs(other, {}), false);
  assert.equal(canEditSongs(other, null), false);
  assert.equal(canEditSongs({ id: 'x', role: 'TEAM_LEADER' }, null), true);
});

test('rascunho: o músico só vê aquele em que é ministro do dia', () => {
  const events = [
    { id: 'a', status: 'DRAFT', leaderId: 'm1' },
    { id: 'b', status: 'DRAFT', leaderId: 'm2' },
    { id: 'c', status: 'PUBLISHED', leaderId: '' },
  ] as never[];
  const ids = (list: { id: string }[]) => list.map((e) => e.id).join('');
  assert.equal(ids(visibleEvents(events, false, 'm1')), 'ac');
  assert.equal(ids(visibleEvents(events, false)), 'c');
  assert.equal(ids(visibleEvents(events, true)), 'abc');
});
