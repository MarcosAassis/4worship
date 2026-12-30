import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { InstrumentType, ScheduleMember, User, WorshipEvent } from '../types';
import { panorama, periodRange, sortPeople } from './panorama';
import { datesBetween, groupDates, MAX_PERIOD_DAYS, changeFunction, changeWarnings, applyChoices, confirmationCount, currentChoices, heldKey, defaultInstrument, servingSummary, unavailability, byPerson, personStatus, visibleEvents, teamProgress } from './roster';

const user = (id: string, extra: Partial<User> = {}): User => ({
  id, name: id, email: '', phone: '', role: 'MUSICIAN', organizationId: 'o', instruments: ['Violão'],
  weeklyAvailability: [], blockedDates: [], createdAt: '', ...extra,
});
const line = (userId: string, instrument: InstrumentType = 'Violão', extra: Partial<ScheduleMember> = {}): ScheduleMember => ({
  id: `${userId}-${instrument}`, userId, user: user(userId), instrument, status: 'PENDING', token: 't', ...extra,
});
const event = (id: string, date: string, members: ScheduleMember[] = [], extra: Partial<WorshipEvent> = {}): WorshipEvent => ({
  id, organizationId: 'o', title: id, date, time: '19:00', location: '', leaderId: '', leaderName: '',
  status: 'PUBLISHED', members, setlist: [], createdAt: '', ...extra,
});
let n = 0;
const ids = () => ({ id: `n${(n += 1)}`, token: 't' });

test('histórico: ignora recusa, falta, rascunho passado e o próprio culto', () => {
  const events = [
    event('a', '2026-12-20', [line('ana')]),
    event('b', '2026-12-13', [line('ana', 'Violão', { status: 'DECLINED' })]),
    event('c', '2026-12-06', [line('ana', 'Violão', { noShowAt: 'x' })]),
    event('d', '2026-12-27', [line('ana')], { status: 'DRAFT' }),
    event('velha', '2026-01-01', [line('ana')]),
    event('f', '2027-01-10', [line('ana')], { status: 'DRAFT' }),
    event('atual', '2027-01-03', [line('ana')]),
  ];
  assert.deepEqual(servingSummary('ana', events, '2026-12-29', 'atual'), { count: 1, last: '2026-12-20', next: '2027-01-10' });
});

test('indisponibilidade: data bloqueada com motivo e mesmo horário; semana não conta', () => {
  const target = event('t', '2027-01-03');
  const blocked = user('ana', { blockedDates: ['2027-01-03'], blockedReasons: { '2027-01-03': 'Viagem' } });
  assert.deepEqual(unavailability(blocked, target, []), { text: 'marcou que não pode nesta data', detail: 'Viagem' });
  const weekly = user('bia', { weeklyAvailability: [{ day: 'DOMINGO_NOITE', available: false, notes: 'Plantão' }] });
  assert.equal(unavailability(weekly, target, []), null);
  const other = event('Ensaio', '2027-01-03', [line('caio')], { time: '18:00' });
  assert.match(unavailability(user('caio'), target, [other])!.text, /mesmo horário/);
  // Já estar neste culto não é indisponibilidade.
  assert.equal(unavailability(user('ana'), event('t', '2027-01-03', [line('ana')]), []), null);
});

test('função sugerida e linhas novas sem repetir', () => {
  const ana = user('ana', { instruments: ['Violão', 'Backing Vocal'] });
  assert.equal(defaultInstrument(ana, [], []), 'Violão');
  assert.equal(defaultInstrument(ana, [], ['Backing Vocal']), 'Backing Vocal');
  assert.equal(defaultInstrument(ana, ['Violão'], []), 'Backing Vocal');
  assert.equal(defaultInstrument(user('x', { instruments: [] }), [], []), '');
  assert.equal(defaultInstrument(user('x', { instruments: [] }), [], ['Bateria']), 'Bateria');

  const target = event('t', '2027-01-03', [line('ana', 'Violão', { status: 'CONFIRMED' })]);
  const roles = (instruments: InstrumentType[], from = target) =>
    applyChoices([{ userId: 'ana', instruments }, { userId: 'saiu', instruments: ['Baixo'] }], [ana], from, ids)
      .map((m) => [m.id, m.instrument, m.status]);
  // Uma função nova substitui a anterior, na mesma linha.
  assert.deepEqual(roles(['Backing Vocal']), [['ana-Violão', 'Backing Vocal', 'PENDING']]);
  // Duas marcadas: fica com as duas e a confirmada não muda.
  const both = roles(['Violão', 'Backing Vocal', 'Backing Vocal']);
  assert.deepEqual(both.map((m) => m.slice(1)), [['Violão', 'CONFIRMED'], ['Backing Vocal', 'PENDING']]);
  // De duas para uma, a outra sai.
  const two = event('t', '2027-01-03', [line('ana'), line('ana', 'Baixo'), line('bia')]);
  assert.deepEqual(roles(['Baixo'], two).map((m) => m[0]), ['ana-Baixo', 'bia-Violão']);
  // Sem função escolhida, nada muda.
  assert.deepEqual(roles([]), [['ana-Violão', 'Violão', 'CONFIRMED']]);
});

test('mudar a função: quem respondeu volta a pendente; culto já começado mantém', () => {
  const confirmed = line('ana', 'Violão', { status: 'CONFIRMED', respondedAt: 'x' });
  const moved = changeFunction(confirmed, 'Baixo', false);
  assert.deepEqual([moved.id, moved.instrument, moved.status, moved.respondedAt, moved.previousInstrument], [confirmed.id, 'Baixo', 'PENDING', undefined, 'Violão']);
  assert.equal(changeFunction(moved, 'Bateria', false).previousInstrument, 'Violão');
  assert.equal(changeFunction(moved, 'Violão', false).previousInstrument, undefined);
  assert.equal(changeFunction(line('ana'), 'Baixo', false).previousInstrument, undefined);
  assert.equal(changeFunction(confirmed, 'Baixo', true).status, 'CONFIRMED');
});

test('avisos antes de perder confirmação, link ou substituição', () => {
  const opts = { started: false, published: false };
  const confirmed = line('ana', 'Violão', { status: 'CONFIRMED' });
  const moved = changeFunction(confirmed, 'Baixo', false);
  assert.match(changeWarnings([confirmed], [moved], opts)[0], /Violão → Baixo.*Pendente/);
  assert.deepEqual(changeWarnings([confirmed], [moved], { ...opts, started: true }), []);
  assert.match(changeWarnings([confirmed], [], opts)[0], /deixa de ser Violão/);
  const draft = line('ana');
  assert.deepEqual(changeWarnings([draft], [], opts), []);
  assert.deepEqual(changeWarnings([draft], [draft], { ...opts, openRequests: new Set([draft.id]) }), []);
  assert.match(changeWarnings([draft], [], { ...opts, openRequests: new Set([draft.id]) })[0], /substituição/);
  assert.equal(changeWarnings([{ ...draft, linkedAt: 'x' }], [], opts).length, 1);
});

test('falta registrada é citada antes de apagar', () => {
  const missed = line('ana', 'Violão', { noShowAt: 'x' });
  assert.match(changeWarnings([missed], [], { started: true, published: true })[0], /falta registrada/);
});

test('de duas para uma nova, reaproveita a linha com link, resposta ou falta', () => {
  const ana = user('ana');
  for (const extra of [{ linkedAt: 'x' }, { notifiedAt: 'x' }, { status: 'CONFIRMED' as const }, { noShowAt: 'x' }]) {
    const from = event('t', '2027-01-03', [line('ana', 'Violão'), line('ana', 'Baixo', extra)]);
    const next = applyChoices([{ userId: 'ana', instruments: ['Bateria'] }], [ana], from, ids, true);
    assert.deepEqual(next.map((m) => [m.id, m.instrument]), [['ana-Baixo', 'Bateria']]);
  }
});

test('escolha feita antes de a função mudar é descartada', () => {
  const before = event('t', '2027-01-03', [line('ana', 'Violão')]);
  const choice = { userId: 'ana', instruments: ['Violão' as const], base: heldKey(before, 'ana') };
  assert.equal(currentChoices([choice], before).length, 1);
  assert.equal(currentChoices([choice], event('t', '2027-01-03', [line('ana', 'Baixo')])).length, 0);
  assert.equal(currentChoices([choice], event('t', '2027-01-03', [])).length, 0);
});

test('período vira uma data por dia e avisa na escala em qualquer dia dele', () => {
  const dates = datesBetween('2026-12-30', '2027-01-03');
  assert.deepEqual(dates, ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.deepEqual(datesBetween('2027-01-03', '2027-01-02'), []);
  assert.equal(datesBetween('2027-01-01', '2030-01-01').length, MAX_PERIOD_DAYS + 1);
  const away = user('ana', { blockedDates: dates, blockedReasons: Object.fromEntries(dates.map((d) => [d, 'Férias'])) });
  for (const date of dates) assert.equal(unavailability(away, event('t', date), [])?.detail, 'Férias');
  assert.equal(unavailability(away, event('t', '2027-01-04'), []), null);
});

test('datas seguidas com o mesmo motivo e a mesma trava formam um período', () => {
  const ranges = groupDates(
    ['2027-01-03', '2027-01-01', '2027-01-02', '2027-01-04', '2027-01-06'],
    { '2027-01-01': 'a', '2027-01-02': 'a', '2027-01-03': 'b', '2027-01-04': 'b' },
    (date) => date === '2027-01-04',
  );
  assert.deepEqual(ranges.map((r) => [r.start, r.end, r.reason, r.locked]), [
    ['2027-01-01', '2027-01-02', 'a', false],
    ['2027-01-03', '2027-01-03', 'b', false],
    ['2027-01-04', '2027-01-04', 'b', true],
    ['2027-01-06', '2027-01-06', undefined, false],
  ]);
});

test('confirmação conta por culto, não por função', () => {
  const yes = { status: 'CONFIRMED' } as const;
  const events = [
    event('a', '2027-01-03', [line('ana', 'Violão', yes), line('ana', 'Baixo', yes)]),
    event('b', '2027-01-10', [line('ana', 'Violão', yes), line('ana', 'Baixo')]),
    event('rascunho', '2027-01-17', [line('ana', 'Violão', yes)], { status: 'DRAFT' }),
    event('sem', '2027-01-24', [line('bia')]),
  ];
  assert.deepEqual(confirmationCount('ana', events), { asked: 2, confirmed: 1 });
});

test('uma confirmação por pessoa: confirmado só com todas as funções confirmadas', () => {
  const line = (instrument: string, status: ScheduleMember['status'], extra: Partial<ScheduleMember> = {}) =>
    ({ id: instrument, userId: 'ana', instrument, status, ...extra }) as ScheduleMember;
  assert.equal(personStatus([line('Violão', 'CONFIRMED'), line('Baixo', 'CONFIRMED')]), 'CONFIRMED');
  assert.equal(personStatus([line('Violão', 'CONFIRMED'), line('Baixo', 'PENDING')]), 'PENDING');
  assert.equal(personStatus([line('Violão', 'DECLINED'), line('Baixo', 'PENDING')]), 'DECLINED');
  assert.equal(personStatus([line('Violão', 'DECLINED'), line('Baixo', 'PENDING', { previousInstrument: 'Piano' as never })]), 'PENDING');
  assert.equal(byPerson([line('Violão', 'PENDING'), line('Baixo', 'PENDING')]).length, 1);
});

test('rascunho só aparece para a liderança, sem mexer na lista original', () => {
  const all = [
    event('a', '2027-01-03'),
    event('r', '2027-01-10', [line('ana')], { status: 'DRAFT' }),
    event('c', '2027-01-17', [], { status: 'COMPLETED' }),
  ];
  assert.equal(visibleEvents(all, true), all);
  assert.deepEqual(visibleEvents(all, false).map((e) => e.id), ['a', 'c']);
  assert.equal(all.length, 3);
});

test('panorama: meses inteiros até o fim do atual', () => {
  assert.deepEqual(periodRange(1, '2026-12-15'), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(periodRange(3, '2027-01-02'), { from: '2026-11-01', to: '2027-01-31' });
  assert.deepEqual(periodRange(12, '2028-02-29'), { from: '2027-03-01', to: '2028-02-29' });
});

test('panorama: sem rascunho, uma resposta por pessoa, faltas e quem não foi escalado', () => {
  const event = (date: string, members: ScheduleMember[], status: WorshipEvent['status'] = 'PUBLISHED') =>
    ({ date, status, members }) as WorshipEvent;
  const result = panorama(
    [
      event('2026-12-06', [line('a', 'Violão', { status: 'CONFIRMED', noShowAt: 'x' }), line('a', 'Baixo', { status: 'CONFIRMED' }), line('b', 'Violão', { status: 'DECLINED', noShowAt: 'x' })]),
      event('2026-12-13', [line('a', 'Violão', { status: 'PENDING' }), line('saiu', 'Baixo', { status: 'CONFIRMED' })], 'COMPLETED'),
      event('2026-12-20', [line('a', 'Violão', { status: 'CONFIRMED' })], 'DRAFT'),
      event('2026-11-29', [line('a', 'Violão', { status: 'CONFIRMED' })]),
    ],
    [user('a'), user('b'), user('c')],
    periodRange(1, '2026-12-15'),
  );
  assert.equal(result.events, 2);
  assert.deepEqual(result.totals, { scheduled: 4, confirmed: 2, declined: 1, pending: 1, missed: 1 });
  assert.deepEqual(
    result.people.map((p) => [p.user.id, p.scheduled, p.confirmed, p.declined, p.pending, p.missed]),
    [['a', 2, 1, 0, 1, 1], ['b', 1, 0, 1, 0, 0], ['c', 0, 0, 0, 0, 0]],
  );
  assert.deepEqual(sortPeople(result.people, 'least').map((p) => p.user.id), ['c', 'b', 'a']);
  assert.deepEqual(sortPeople(result.people, 'declined').map((p) => p.user.id), ['b', 'a', 'c']);
});

test('progresso da equipe conta pessoas, não funções', () => {
  const line = (userId: string, status: string) => ({ id: userId + status, userId, status, instrument: 'Violão' }) as never;
  const members = [line('a', 'CONFIRMED'), line('a', 'CONFIRMED'), line('b', 'PENDING'), line('c', 'DECLINED')];
  assert.deepEqual(teamProgress(members), { total: 3, confirmed: 1, declined: 1, pending: 1, text: '1 de 3 confirmados' });
  assert.equal(teamProgress([line('a', 'CONFIRMED')]).text, '1 de 1 confirmado');
  assert.equal(teamProgress([]).text, 'Sem equipe');
});
