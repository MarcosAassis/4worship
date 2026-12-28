import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { InstrumentType, ScheduleMember, User, WorshipEvent } from '../types';
import {
  applyPicks,
  blockReason,
  eventNotes,
  rankCandidates,
  suggestMany,
  suggestPositions,
  suggestRoster,
  type Position,
} from './autoSchedule';

const user = (id: string, instruments: InstrumentType[], extra: Partial<User> = {}): User => ({
  id,
  name: id,
  email: `${id}@example.com`,
  phone: '',
  role: 'MUSICIAN',
  organizationId: 'org',
  instruments,
  weeklyAvailability: [],
  blockedDates: [],
  createdAt: '',
  ...extra,
});

const line = (u: User, instrument = u.instruments[0], extra: Partial<ScheduleMember> = {}): ScheduleMember => ({
  id: `${u.id}-${instrument}`,
  userId: u.id,
  user: u,
  instrument,
  status: 'PENDING',
  token: u.id,
  ...extra,
});

const event = (
  id: string,
  date: string,
  members: ScheduleMember[] = [],
  extra: Partial<WorshipEvent> = {},
): WorshipEvent => ({
  id,
  organizationId: 'org',
  title: id,
  date,
  time: '19:00',
  location: '',
  leaderId: '',
  leaderName: '',
  status: 'DRAFT',
  members,
  setlist: [],
  createdAt: '',
  ...extra,
});

// 2030-03-10 é domingo.
const target = event('alvo', '2030-03-10');
const one = (instrument: InstrumentType, quantity = 1): Position[] => [{ instrument, quantity }];
const names = (plan: { picks: { userId: string }[] }) => plan.picks.map((p) => p.userId);

test('só escolhe quem toca a função', () => {
  const users = [user('ana', ['Violão']), user('bia', ['Bateria'])];
  assert.deepEqual(names(suggestRoster(target, one('Bateria'), [target], users)), ['bia']);
  const empty = suggestRoster(target, one('Baixo'), [target], users);
  assert.equal(empty.unfilled[0].reason, 'Ninguém da equipe está cadastrado em Baixo.');
});

test('respeita data bloqueada e dia da semana, sem citar motivos', () => {
  const users = [
    user('ana', ['Baixo'], { blockedDates: ['2030-03-10'], blockedReasons: { '2030-03-10': 'cirurgia' } }),
    user('bia', ['Baixo'], {
      weeklyAvailability: [{ day: 'DOMINGO_NOITE', available: false, notes: 'faculdade' }],
    }),
    user('cida', ['Baixo'], { weeklyAvailability: [{ day: 'DOMINGO_MANHA', available: false }] }),
  ];
  const plan = suggestRoster(target, one('Baixo', 2), [target], users);
  assert.deepEqual(names(plan), ['cida']);
  assert.match(plan.unfilled[0].reason, /ana: marcou que não pode nesta data; bia: não pode domingo à noite/);
  assert.doesNotMatch(JSON.stringify(plan), /cirurgia|faculdade/);
  const morning = { ...target, time: '09:00' };
  assert.deepEqual(names(suggestRoster(morning, one('Baixo', 2), [morning], users)), ['bia']);
});

test('dias de terça, quinta e sexta também são verificados', () => {
  for (const [date, day] of [
    ['2030-03-12', 'TERCA'],
    ['2030-03-14', 'QUINTA'],
    ['2030-03-15', 'SEXTA'],
  ] as const) {
    const u = user('ana', ['Baixo'], { weeklyAvailability: [{ day, available: false }] });
    assert.match(blockReason(u, event('x', date), [])!, /^não pode/);
  }
});

test('não escala quem já está em outro culto no mesmo horário', () => {
  const users = [user('ana', ['Baixo']), user('bia', ['Baixo'])];
  const same = event('ensaio', '2030-03-10', [line(users[0])]);
  assert.deepEqual(names(suggestRoster(target, one('Baixo', 2), [target, same], users)), ['bia']);
  const overlapping = event('tarde', '2030-03-10', [line(users[0])], { time: '18:00', endTime: '20:00' });
  assert.deepEqual(names(suggestRoster(target, one('Baixo', 2), [target, overlapping], users)), ['bia']);
  const morning = event('manha', '2030-03-10', [line(users[0])], { time: '09:00', endTime: '11:00' });
  assert.equal(suggestRoster(target, one('Baixo', 2), [target, morning], users).picks.length, 2);
});

test('uma função por pessoa, mantendo quem já está', () => {
  const both = user('ana', ['Violão', 'Baixo']);
  const bia = user('bia', ['Violão']);
  const positions: Position[] = [...one('Violão'), ...one('Baixo')];
  const plan = suggestRoster(target, positions, [target], [both, bia]);
  assert.deepEqual(plan.picks.map((p) => `${p.instrument}:${p.userId}`), ['Violão:bia', 'Baixo:ana']);

  const filled = event('alvo', '2030-03-10', [line(bia)]);
  const rest = suggestRoster(filled, positions, [filled], [both, bia]);
  assert.deepEqual(names(rest), ['ana']);
  assert.equal(rest.unfilled.length, 0);
});

test('troca alguém de função para preencher todas as vagas', () => {
  // Três funções com a mesma folga: a escolha simples deixaria o Baixo vazio.
  const users = [
    user('a', ['Violão', 'Guitarra', 'Baixo']),
    user('b', ['Violão']),
    user('c', ['Guitarra', 'Baixo']),
  ];
  const positions: Position[] = [...one('Violão'), ...one('Guitarra'), ...one('Baixo')];
  const plan = suggestRoster(target, positions, [target], users);
  assert.equal(plan.picks.length, 3);
  assert.equal(new Set(names(plan)).size, 3);
});

test('rodízio: menos escalas primeiro, depois quem está há mais tempo sem servir', () => {
  const [ana, bia, cida, duda] = ['ana', 'bia', 'cida', 'duda'].map((id) => user(id, ['Bateria']));
  const events = [
    target,
    event('e1', '2030-02-03', [line(ana)]),
    event('e2', '2030-02-24', [line(ana)]),
    event('e3', '2030-02-10', [line(bia)]),
    event('e4', '2030-03-03', [line(cida)]),
  ];
  const { eligible } = rankCandidates('Bateria', target, events, [ana, bia, cida, duda]);
  assert.deepEqual(eligible.map((c) => c.userId), ['duda', 'bia', 'cida', 'ana']);
  assert.match(eligible[0].reason, /sem escala anterior/);
  assert.match(eligible[1].reason, /1 escala .*última vez há 28 dias \(10\/02\)/);
});

test('faltas e recusas recentes perdem prioridade', () => {
  const [ana, bia, cida] = ['ana', 'bia', 'cida'].map((id) => user(id, ['Bateria']));
  const events = [
    target,
    event('e1', '2030-03-03', [line(ana, 'Bateria', { noShowAt: 'x' })]),
    event('e2', '2030-03-02', [line(bia, 'Bateria', { status: 'DECLINED', declineReason: 'viagem' })]),
    event('e3', '2030-02-20', [line(cida)]),
  ];
  const ranked = rankCandidates('Bateria', target, events, [ana, bia, cida]).eligible;
  // Uma recusa avisada não penaliza; a falta sem aviso pesa mais que uma escala.
  assert.deepEqual(ranked.map((c) => c.userId), ['bia', 'cida', 'ana']);
  assert.match(ranked[2].reason, /1 falta sem aviso/);
  assert.doesNotMatch(JSON.stringify(ranked), /viagem/);
});

test('o resultado não depende da ordem dos dados', () => {
  const users = ['d', 'b', 'a', 'c'].map((id) => user(id, ['Violão', 'Baixo']));
  const events = [target, event('e1', '2030-03-03', [line(users[0])])];
  const positions: Position[] = [...one('Violão', 2), ...one('Baixo')];
  assert.deepEqual(
    suggestRoster(target, positions, events, users),
    suggestRoster(target, positions, [...events].reverse(), [...users].reverse()),
  );
});

test('várias escalas: o rodízio conta as sugestões anteriores', () => {
  const users = ['ana', 'bia', 'cida'].map((id) => user(id, ['Bateria']));
  const events = [event('s3', '2030-03-24'), event('s1', '2030-03-10'), event('s2', '2030-03-17')];
  const plans = suggestMany(
    events.map((e) => ({ eventId: e.id, positions: one('Bateria') })),
    events,
    users,
  );
  assert.deepEqual(plans.map((p) => `${p.eventId}:${names(p)[0]}`), ['s1:ana', 's2:bia', 's3:cida']);

  const twins = [event('a', '2030-03-10'), event('b', '2030-03-10')];
  const both = suggestMany(twins.map((e) => ({ eventId: e.id, positions: one('Bateria') })), twins, [users[0]]);
  assert.deepEqual(both.map((p) => p.picks.length), [1, 0]);
});

test('funções vêm da escala anterior mais parecida', () => {
  const ana = user('ana', ['Violão']);
  const bia = user('bia', ['Violão']);
  const events = [
    target,
    event('domingo', '2030-03-03', [line(ana), line(bia)]),
    event('quarta', '2030-03-06', [line(ana, 'Baixo')]),
  ];
  const { positions, source } = suggestPositions(target, events);
  assert.deepEqual(positions, [{ instrument: 'Violão', quantity: 2 }]);
  assert.match(source, /"domingo" \(03\/03\)/);
  assert.equal(suggestPositions(target, [target]).positions.length, 5);
});

test('aplicar mantém a equipe, confere de novo e não publica', () => {
  const ana = user('ana', ['Violão']);
  const bia = user('bia', ['Baixo']);
  const draft = event('alvo', '2030-03-10', [line(ana)]);
  const picks = [{ instrument: 'Baixo' as const, userId: 'bia', reason: '' }];
  const ids = () => ({ id: 'novo', token: 'tk' });
  const done = applyPicks(draft, picks, [draft], [ana, bia], ids);
  assert.equal(done.event.status, 'DRAFT');
  assert.deepEqual(done.event.members.map((m) => [m.userId, m.status, m.notifiedAt]), [
    ['ana', 'PENDING', undefined],
    ['bia', 'PENDING', undefined],
  ]);
  const late = applyPicks(draft, picks, [draft], [ana, { ...bia, blockedDates: ['2030-03-10'] }], ids);
  assert.equal(late.event, draft);
  assert.match(late.skipped[0], /não pode nesta data/);
  assert.match(applyPicks({ ...draft, status: 'PUBLISHED' }, picks, [], [bia], ids).skipped[0], /rascunho/);
});

test('avisa sobre período aberto e quem está na escala sem poder', () => {
  const ana = user('ana', ['Violão'], { blockedDates: ['2030-03-10'] });
  const draft = event('alvo', '2030-03-10', [line(ana)]);
  const periods = [{ id: 'p', title: '', startsOn: '2030-03-01', endsOn: '2030-03-31' }];
  const notes = eventNotes(draft, [draft], periods, 0);
  assert.equal(notes.length, 2);
  assert.match(notes[1], /ana continua na escala/);
});
