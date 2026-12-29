// Escala automática por regras: sem IA e sem serviços externos.
// Funções puras e determinísticas. As explicações nunca citam motivo de ausência.
import type { AvailabilityPeriod, DayOfWeek, InstrumentType, ScheduleMember, User, WorshipEvent } from '../types';
import { hasStarted } from './dates';

/** Dias, antes e depois do culto, em que as escalas contam para o rodízio. */
export const WINDOW_DAYS = 60;
/** Duração suposta de um culto sem hora final. */
const DEFAULT_MINUTES = 120;
/** Menos pessoas que isto não é uma escala completa para servir de modelo. */
const MIN_TEAM = 3;

/** Funções de escala. Não são permissões: quem manda no app é o papel (administrador, líder, músico). */
export const FUNCTION_GROUPS: { title: string; functions: InstrumentType[] }[] = [
  { title: 'Vozes', functions: ['Vocal Líder', 'Backing Vocal'] },
  {
    title: 'Instrumentos',
    functions: ['Violão', 'Guitarra', 'Teclado / Piano', 'Baixo', 'Bateria', 'Percussão', 'Saxofone', 'Violino', 'Flauta', 'Trompete'],
  },
  {
    title: 'Técnica e mídia',
    functions: ['Mesa de Som (Áudio)', 'Transmissão / Live', 'Projeção / Mídia', 'Iluminação', 'Fotografia', 'Vídeo'],
  },
  { title: 'Liderança', functions: ['Ministro', 'Líder', 'Pastor', 'Coordenador Musical'] },
];

export const INSTRUMENTS: InstrumentType[] = FUNCTION_GROUPS.flatMap((g) => g.functions);

/** O que o banco sem a migração 001100 aceita no cadastro das pessoas. */
export const ORIGINAL_INSTRUMENTS: InstrumentType[] = [
  'Vocal Líder', 'Backing Vocal', 'Violão', 'Guitarra', 'Teclado / Piano', 'Baixo', 'Bateria',
  'Percussão', 'Saxofone', 'Mesa de Som (Áudio)', 'Transmissão / Live', 'Projeção / Mídia',
];

const DEFAULT_POSITIONS: InstrumentType[] = ['Vocal Líder', 'Violão', 'Teclado / Piano', 'Baixo', 'Bateria'];

export interface Position {
  instrument: InstrumentType;
  quantity: number;
}

export interface Candidate {
  userId: string;
  name: string;
  reason: string;
}

export interface Pick {
  instrument: InstrumentType;
  userId: string;
  reason: string;
}

export interface Unfilled {
  instrument: InstrumentType;
  quantity: number;
  reason: string;
}

export interface Plan {
  eventId: string;
  picks: Pick[];
  unfilled: Unfilled[];
}

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const when = (e: { date: string; time: string }) => `${e.date} ${e.time}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Dia e turno do culto, para achar a escala anterior mais parecida. */
export function weekDayKey(date: string, time: string): DayOfWeek | undefined {
  const day = weekday(date);
  if (day === 0) return minutes(time) < 13 * 60 ? 'DOMINGO_MANHA' : 'DOMINGO_NOITE';
  return ([undefined, undefined, 'TERCA', 'QUARTA', 'QUINTA', 'SEXTA', 'SABADO'] as const)[day];
}

/** Só rascunho que ainda não começou recebe sugestão. */
export const canSuggestFor = (event: WorshipEvent, timeZone?: string, now?: Date) =>
  event.status === 'DRAFT' && !hasStarted(event, timeZone, now);

function interval(e: WorshipEvent): [number, number] {
  const start = dayNumber(e.date) * 1440 + minutes(e.time);
  // Fim antes do início é no dia seguinte; sem fim, vale a duração padrão.
  const length = e.endTime ? (minutes(e.endTime) - minutes(e.time) + 1440) % 1440 : 0;
  return [start, start + (length || DEFAULT_MINUTES)];
}

/** Os horários se cruzam, inclusive passando da meia-noite. */
export function sameTime(a: WorshipEvent, b: WorshipEvent): boolean {
  const [startA, endA] = interval(a);
  const [startB, endB] = interval(b);
  return startA < endB && startB < endA;
}

/** Por que a pessoa não pode entrar neste culto, ou null se pode. */
export function blockReason(user: User, event: WorshipEvent, events: WorshipEvent[]): string | null {
  const active = (m: ScheduleMember) => m.userId === user.id && m.status !== 'DECLINED';
  if (event.members.some((m) => m.userId === user.id)) {
    return event.members.some(active) ? 'já está nesta escala' : 'recusou esta escala';
  }
  if (user.blockedDates.includes(event.date)) return 'marcou que não pode nesta data';
  // Escolha fixa do culto citado: primeiro onde a pessoa não recusou, depois por data e nome.
  const other = events
    .filter((e) => e.id !== event.id && sameTime(e, event) && e.members.some((m) => m.userId === user.id))
    .sort(
      (a, b) =>
        Number(b.members.some(active)) - Number(a.members.some(active)) ||
        compare(when(a), when(b)) ||
        compare(a.title, b.title) ||
        compare(a.id, b.id),
    )[0];
  if (!other) return null;
  return other.members.some(active)
    ? `já está em "${other.title}" no mesmo horário`
    : `recusou "${other.title}", no mesmo horário`;
}

function history(userId: string, event: WorshipEvent, events: WorshipEvent[], now: string) {
  const target = dayNumber(event.date);
  let served = 0;
  let noShows = 0;
  let declines = 0;
  let last: string | null = null;
  for (const other of events) {
    if (other.id === event.id) continue;
    // Rascunho que já passou nunca foi publicado: ninguém serviu nele.
    if (other.status === 'DRAFT' && when(other) <= now) continue;
    const lines = other.members.filter((m) => m.userId === userId);
    if (!lines.length) continue;
    const inWindow = Math.abs(dayNumber(other.date) - target) <= WINDOW_DAYS;
    if (lines.some((m) => m.noShowAt && m.status !== 'DECLINED')) {
      if (inWindow) noShows += 1;
    } else if (lines.some((m) => m.status !== 'DECLINED')) {
      if (inWindow) served += 1;
      if (when(other) <= when(event) && (!last || other.date > last)) last = other.date;
    } else if (inWindow) {
      declines += 1;
    }
  }
  // Falta sem aviso pesa como duas escalas; recusas avisadas só pesam a partir da segunda.
  return { served, noShows, declines, last, load: served + noShows * 2 + Math.floor(declines / 2) };
}

function explain(h: ReturnType<typeof history>, date: string): string {
  const parts = [
    h.served
      ? `${plural(h.served, 'escala', 'escalas')} nos ${WINDOW_DAYS} dias antes ou depois`
      : `Nenhuma escala nos ${WINDOW_DAYS} dias antes ou depois`,
  ];
  if (h.last) {
    const days = dayNumber(date) - dayNumber(h.last);
    parts.push(days === 0 ? 'serviu no mesmo dia' : `última vez há ${plural(days, 'dia', 'dias')} (${shortDate(h.last)})`);
  } else {
    parts.push('sem escala anterior registrada');
  }
  if (h.noShows) parts.push(`${plural(h.noShows, 'falta', 'faltas')} sem aviso (perde prioridade)`);
  if (h.declines > 1) parts.push(`${h.declines} recusas recentes (perde um pouco de prioridade)`);
  return `${parts.join(' · ')}.`;
}

/**
 * Quem pode entrar nesta função, do primeiro ao último do rodízio.
 * `now` ("AAAA-MM-DD HH:MM") serve para ignorar rascunhos que já passaram.
 */
export function rankCandidates(
  instrument: InstrumentType,
  event: WorshipEvent,
  events: WorshipEvent[],
  users: User[],
  now = '',
): { eligible: Candidate[]; excluded: Candidate[] } {
  const players = users.filter((u) => u.instruments.includes(instrument));
  const eligible: (Candidate & { load: number; noShows: number; last: string })[] = [];
  const excluded: Candidate[] = [];
  for (const user of players) {
    const blocked = blockReason(user, event, events);
    if (blocked) {
      excluded.push({ userId: user.id, name: user.name, reason: blocked });
      continue;
    }
    const h = history(user.id, event, events, now);
    const reason = explain(h, event.date);
    eligible.push({ userId: user.id, name: user.name, reason, load: h.load, noShows: h.noShows, last: h.last ?? '' });
  }
  const byName = (a: Candidate, b: Candidate) =>
    a.name.localeCompare(b.name, 'pt-BR') || compare(a.userId, b.userId);
  // No empate, quem faltou sem avisar fica atrás, mesmo que nunca tenha servido.
  eligible.sort((a, b) => a.load - b.load || a.noShows - b.noShows || compare(a.last, b.last) || byName(a, b));
  excluded.sort(byName);
  return { eligible: eligible.map(({ userId, name, reason }) => ({ userId, name, reason })), excluded };
}

/** Funções preenchidas pela escala anterior mais parecida. A liderança pode mudar. */
export function suggestPositions(
  event: WorshipEvent,
  events: WorshipEvent[],
): { positions: Position[]; source: string } {
  const likeness = (e: WorshipEvent) =>
    (weekDayKey(e.date, e.time) === weekDayKey(event.date, event.time) && weekday(e.date) === weekday(event.date) ? 2 : 0) +
    (e.title.trim().toLowerCase() === event.title.trim().toLowerCase() ? 1 : 0);
  // Modelo: escala completa já publicada; rascunho só quando não há nenhuma publicada.
  const active = (e: WorshipEvent) => e.members.filter((m) => m.status !== 'DECLINED');
  // Funções em que só houve recusa: a escala ficou com um buraco.
  const uncovered = (e: WorshipEvent) =>
    INSTRUMENTS.filter(
      (i) => e.members.some((m) => m.instrument === i) && !active(e).some((m) => m.instrument === i),
    );
  const prior = events.filter((e) => e.id !== event.id && when(e) < when(event));
  const published = prior.filter((e) => e.status !== 'DRAFT');
  const previous = (published.length ? published : prior)
    .filter((e) => active(e).length >= MIN_TEAM)
    .sort((a, b) => uncovered(a).length - uncovered(b).length || likeness(b) - likeness(a) || compare(when(b), when(a)) || compare(a.id, b.id))[0];

  const count = (members: ScheduleMember[], instrument: InstrumentType) =>
    members.filter((m) => m.instrument === instrument && m.status !== 'DECLINED').length;
  const positions = INSTRUMENTS.map((instrument) => ({
    instrument,
    quantity: Math.max(
      previous ? count(previous.members, instrument) : Number(DEFAULT_POSITIONS.includes(instrument)),
      count(event.members, instrument),
    ),
  })).filter((p) => p.quantity > 0);

  if (!previous) return { positions, source: 'Nenhuma escala anterior completa para copiar: funções básicas.' };
  const from = previous.status === 'DRAFT' ? 'do rascunho' : 'da escala publicada';
  const left = uncovered(previous).filter((i) => !positions.some((p) => p.instrument === i));
  return {
    positions,
    source:
      `Funções copiadas ${from} "${previous.title}" (${shortDate(previous.date)}).` +
      (left.length ? ` Só houve recusa em ${left.join(', ')}: adicione se precisar.` : ''),
  };
}

/** Vagas que faltam, descontando quem já está na escala e não recusou. */
export function openSlots(event: WorshipEvent, positions: Position[]): Position[] {
  return positions
    .map(({ instrument, quantity }) => ({
      instrument,
      quantity: Math.max(
        0,
        quantity - event.members.filter((m) => m.instrument === instrument && m.status !== 'DECLINED').length,
      ),
    }))
    .filter((p) => p.quantity > 0);
}

export function suggestRoster(
  event: WorshipEvent,
  positions: Position[],
  events: WorshipEvent[],
  users: User[],
  now = '',
): Plan {
  const open = openSlots(event, positions);
  const ranked = new Map(open.map((p) => [p.instrument, rankCandidates(p.instrument, event, events, users, now)]));
  // Primeiro as funções com menos folga, para não gastar quem só ela tem.
  const slack = (p: Position) => ranked.get(p.instrument)!.eligible.length - p.quantity;
  const slots = [...open]
    .sort((a, b) => slack(a) - slack(b) || INSTRUMENTS.indexOf(a.instrument) - INSTRUMENTS.indexOf(b.instrument))
    .flatMap((p) => Array.from({ length: p.quantity }, () => p.instrument));

  const owner = new Map<string, number>();
  const chosen: (Candidate | undefined)[] = slots.map(() => undefined);
  // Uma função por pessoa. Se preciso, troca alguém de função para preencher mais vagas.
  const assign = (slot: number, visited: Set<string>): boolean => {
    const candidates = ranked.get(slots[slot])!.eligible;
    const take = (c: Candidate) => {
      owner.set(c.userId, slot);
      chosen[slot] = c;
      return true;
    };
    const free = candidates.find((c) => !owner.has(c.userId));
    if (free) return take(free);
    for (const c of candidates) {
      if (visited.has(c.userId)) continue;
      visited.add(c.userId);
      if (assign(owner.get(c.userId)!, visited)) return take(c);
    }
    return false;
  };
  slots.forEach((_, slot) => assign(slot, new Set()));

  const picks: Pick[] = [];
  const unfilled: Unfilled[] = [];
  for (const { instrument } of [...open].sort(
    (a, b) => INSTRUMENTS.indexOf(a.instrument) - INSTRUMENTS.indexOf(b.instrument),
  )) {
    let missing = 0;
    slots.forEach((name, slot) => {
      if (name !== instrument) return;
      const c = chosen[slot];
      if (c) picks.push({ instrument, userId: c.userId, reason: c.reason });
      else missing += 1;
    });
    if (missing) {
      const { eligible, excluded } = ranked.get(instrument)!;
      const causes = [
        ...excluded.map((c) => `${c.name}: ${c.reason}`),
        ...eligible
          .filter((c) => slots[owner.get(c.userId)!] !== instrument)
          .map((c) => `${c.name}: ficou em ${slots[owner.get(c.userId)!]} neste culto`),
      ];
      unfilled.push({
        instrument,
        quantity: missing,
        reason:
          eligible.length + excluded.length === 0
            ? `Ninguém da equipe está cadastrado em ${instrument}.`
            : causes.length
              ? `Não há mais ninguém disponível. ${causes.join('; ')}.`
              : 'Todos os que tocam esta função já foram escolhidos.',
      });
    }
  }
  return { eventId: event.id, picks, unfilled };
}

/** Linhas provisórias, para o rodízio e os horários levarem a prévia em conta. */
export function withPicks(event: WorshipEvent, picks: Pick[], users: User[]): WorshipEvent {
  const added = picks.flatMap((pick): ScheduleMember[] => {
    const user = users.find((u) => u.id === pick.userId);
    const id = `previa_${event.id}_${pick.userId}`;
    return user ? [{ id, userId: user.id, user, instrument: pick.instrument, status: 'PENDING', token: id }] : [];
  });
  return { ...event, members: [...event.members, ...added] };
}

/** Várias escalas de uma vez, em ordem de data: cada uma conta para as seguintes. */
export function suggestMany(
  requests: { eventId: string; positions: Position[] }[],
  events: WorshipEvent[],
  users: User[],
  now = '',
): Plan[] {
  let current = events;
  return requests
    .map((r) => ({ ...r, event: events.find((e) => e.id === r.eventId)! }))
    .filter((r) => r.event)
    .sort((a, b) => compare(when(a.event), when(b.event)) || compare(a.eventId, b.eventId))
    .map(({ eventId, positions }) => {
      const event = current.find((e) => e.id === eventId)!;
      const plan = suggestRoster(event, positions, current, users, now);
      current = current.map((e) => (e.id === eventId ? withPicks(e, plan.picks, users) : e));
      return plan;
    });
}

/** Avisos da prévia: período ainda aberto e quem já estava na escala mas não pode. */
export function eventNotes(
  event: WorshipEvent,
  events: WorshipEvent[],
  users: User[],
  periods: AvailabilityPeriod[] = [],
  now: number = Date.now(),
): string[] {
  const notes: string[] = [];
  const open = periods.some(
    (p) =>
      event.date >= p.startsOn &&
      event.date <= p.endsOn &&
      !p.closedAt &&
      (!p.closesAt || Date.parse(p.closesAt) > now),
  );
  if (open) notes.push('O período de restrições desta data ainda está aberto: a equipe ainda pode marcar que não pode.');
  for (const member of event.members) {
    if (member.status === 'DECLINED') continue;
    // A linha da escala guarda uma cópia: datas e nome vêm do cadastro atual.
    const user = users.find((u) => u.id === member.userId);
    if (!user) {
      notes.push(`${member.user.name} continua na escala, mas não está mais na equipe.`);
      continue;
    }
    const reason = blockReason(user, { ...event, members: [] }, events);
    if (reason) notes.push(`${user.name} continua na escala, mas ${reason}.`);
  }
  return notes;
}

/**
 * Acrescenta as escolhas a uma escala em rascunho, mantendo quem já estava.
 * Confere de novo com os dados atuais e devolve quem ficou de fora.
 */
export function applyPicks(
  event: WorshipEvent,
  picks: Pick[],
  events: WorshipEvent[],
  users: User[],
  ids: () => { id: string; token: string },
): { event: WorshipEvent; skipped: string[] } {
  const skipped: string[] = [];
  let next = event;
  for (const pick of picks) {
    const user = users.find((u) => u.id === pick.userId);
    if (!user) {
      skipped.push(`${pick.instrument}: a pessoa não está mais na equipe.`);
      continue;
    }
    const reason = next.status !== 'DRAFT' ? 'a escala não é mais rascunho' : blockReason(user, next, events);
    if (reason) {
      skipped.push(`${user.name} (${pick.instrument}): ${reason}.`);
      continue;
    }
    const member: ScheduleMember = { ...ids(), userId: user.id, user, instrument: pick.instrument, status: 'PENDING' };
    next = { ...next, members: [...next.members, member] };
  }
  return { event: next, skipped };
}
