// Montagem manual da equipe: disponibilidade, histórico recente e escolhas. Funções puras.
import type { AttendanceStatus, InstrumentType, ScheduleMember, User, WorshipEvent } from '../types';
import { blockReason } from './autoSchedule';

/** Dias para trás que contam em "quantas vezes serviu". */
export const RECENT_DAYS = 60;

/**
 * O que a conta pode ver: rascunho é só da liderança. O banco já filtra (migração 001900); isto vale
 * para o modo local e para o banco ainda não atualizado. Só para exibir: nunca grave esta lista.
 */
export const visibleEvents = (events: WorshipEvent[], canManage: boolean): WorshipEvent[] =>
  canManage ? events : events.filter((e) => e.status !== 'DRAFT');

/** As linhas da escala juntas por pessoa, na ordem em que aparecem. */
export function byPerson(members: ScheduleMember[]): ScheduleMember[][] {
  const people = new Map<string, ScheduleMember[]>();
  members.forEach((m) => people.set(m.userId, [...(people.get(m.userId) ?? []), m]));
  return [...people.values()];
}

/**
 * Uma resposta por pessoa, mesmo com duas funções. Só é confirmado com todas confirmadas; mudança
 * de função pede resposta de novo; senão, uma recusa vale mais que um pendente.
 */
export function personStatus(lines: ScheduleMember[]): AttendanceStatus {
  if (lines.some((m) => m.status === 'PENDING' && m.previousInstrument)) return 'PENDING';
  if (lines.some((m) => m.status === 'DECLINED')) return 'DECLINED';
  return lines.some((m) => m.status === 'PENDING') ? 'PENDING' : 'CONFIRMED';
}

export const personStatuses = (members: ScheduleMember[]) => byPerson(members).map(personStatus);

export interface Choice {
  userId: string;
  instruments: InstrumentType[];
  /** `heldKey` da pessoa quando a escolha foi feita. */
  base?: string;
}

export const heldInstruments = (event: WorshipEvent, userId: string): InstrumentType[] =>
  event.members.filter((m) => m.userId === userId).map((m) => m.instrument);

/** Muda quando as funções da pessoa neste culto mudam. */
export const heldKey = (event: WorshipEvent, userId: string) => heldInstruments(event, userId).sort().join('|');

/** Escolhas ainda válidas: a feita antes de uma troca ou retirada desfaria a mudança. */
export const currentChoices = (choices: Choice[], event: WorshipEvent) =>
  choices.filter((c) => c.base === undefined || c.base === heldKey(event, c.userId));

/**
 * Por que a pessoa não poderia servir neste culto. `detail` é o motivo escrito por ela e só existe
 * quando o banco o entregou a quem está usando: mostre apenas à liderança.
 */
export function unavailability(
  user: User,
  event: WorshipEvent,
  events: WorshipEvent[],
): { text: string; detail?: string } | null {
  const text = blockReason(user, { ...event, members: [] }, events);
  if (!text) return null;
  return { text, detail: user.blockedDates.includes(event.date) ? user.blockedReasons?.[event.date] : undefined };
}

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

export interface Serving {
  /** Vezes que serviu nos últimos RECENT_DAYS dias. */
  count: number;
  last?: string;
  /** Próximo culto, fora este, em que já está escalada. */
  next?: string;
}

/** Recusa e falta não contam; rascunho que já passou nunca valeu. */
export function servingSummary(userId: string, events: WorshipEvent[], today: string, exceptId: string): Serving {
  const result: Serving = { count: 0 };
  for (const event of events) {
    if (event.id === exceptId) continue;
    const served = event.members.some((m) => m.userId === userId && m.status !== 'DECLINED' && !m.noShowAt);
    if (!served) continue;
    if (event.date >= today) {
      if (!result.next || event.date < result.next) result.next = event.date;
    } else if (event.status !== 'DRAFT') {
      if (dayNumber(today) - dayNumber(event.date) <= RECENT_DAYS) result.count += 1;
      if (!result.last || event.date > result.last) result.last = event.date;
    }
  }
  return result;
}

/** A função filtrada, se a pessoa a exerce; senão, a primeira dela que ainda está livre. */
export function defaultInstrument(user: User, held: InstrumentType[], wanted: InstrumentType[]): InstrumentType | '' {
  const free = (list: InstrumentType[]) => list.filter((i) => !held.includes(i));
  const own = free(user.instruments);
  return own.find((i) => wanted.includes(i)) ?? own[0] ?? (wanted.length === 1 ? (free(wanted)[0] ?? '') : '');
}

/**
 * Troca a função sem criar outra linha. Antes de o culto começar, quem já respondeu volta a
 * pendente e precisa confirmar a nova função. Na nuvem o banco aplica a mesma regra.
 */
export function changeFunction(member: ScheduleMember, instrument: InstrumentType, started: boolean): ScheduleMember {
  if (instrument === member.instrument) return member;
  if (started) return { ...member, instrument, previousInstrument: undefined };
  if (member.status === 'PENDING') {
    const back = instrument === member.previousInstrument;
    return { ...member, instrument, previousInstrument: back ? undefined : member.previousInstrument };
  }
  return {
    ...member,
    instrument,
    status: 'PENDING',
    respondedAt: undefined,
    declineReason: undefined,
    previousInstrument: member.instrument,
  };
}

/**
 * A escala depois das escolhas. Para quem foi marcado, as funções escolhidas são as que a pessoa
 * passa a ter: uma função nova troca a que ela tinha (na mesma linha, para o link continuar
 * valendo); só fica com duas quem tem duas marcadas. Quem não foi marcado não muda.
 */
export function applyChoices(
  choices: Choice[],
  users: User[],
  event: WorshipEvent,
  ids: () => { id: string; token: string },
  started = false,
): ScheduleMember[] {
  let members = event.members;
  for (const { userId, instruments } of choices) {
    const user = users.find((u) => u.id === userId && !u.removedAt);
    const chosen = [...new Set(instruments)];
    if (!user || !chosen.length) continue;
    const held = members.filter((m) => m.userId === userId);
    const missing = chosen.filter((i) => !held.some((m) => m.instrument === i));
    // Aproveita primeiro a linha que mais perderia se saísse: link, resposta, falta.
    const weight = (m: ScheduleMember) =>
      (m.notifiedAt || m.linkedAt ? 4 : 0) + (m.status !== 'PENDING' || m.respondedAt ? 2 : 0) + (m.noShowAt ? 1 : 0);
    const reused = held
      .filter((m) => !chosen.includes(m.instrument))
      .sort((a, b) => weight(b) - weight(a))
      .slice(0, missing.length);
    members = members.flatMap((m) => {
      if (m.userId !== userId || chosen.includes(m.instrument)) return [m];
      const index = reused.indexOf(m);
      return index < 0 ? [] : [changeFunction(m, missing[index], started)];
    });
    members = [
      ...members,
      ...missing.slice(reused.length).map((instrument): ScheduleMember => ({ ...ids(), userId, user, instrument, status: 'PENDING' })),
    ];
  }
  return members;
}

/** O que se perde ao passar de `current` para `next`: uma frase por linha afetada. */
export function changeWarnings(
  current: ScheduleMember[],
  next: ScheduleMember[],
  { started, published, openRequests }: { started: boolean; published: boolean; openRequests?: Set<string> },
): string[] {
  return current.flatMap((old) => {
    const now = next.find((m) => m.id === old.id);
    const request = openRequests?.has(old.id) ? ' O pedido de substituição será cancelado.' : '';
    if (!now) {
      const loses = old.status !== 'PENDING' || old.noShowAt || old.notifiedAt || old.linkedAt || published || request;
      const lost = old.noShowAt ? 'a resposta, o link e a falta registrada' : 'a resposta e o link';
      return loses ? [`${old.user.name} deixa de ser ${old.instrument}: ${lost} dessa função se perdem.${request}`] : [];
    }
    if (now.instrument === old.instrument) return [];
    const again = !started && old.status !== 'PENDING' ? ' A presença volta para Pendente e será preciso confirmar de novo.' : '';
    return again || request ? [`${old.user.name}: ${old.instrument} → ${now.instrument}.${again}${request}`] : [];
  });
}

/**
 * Confirmação por culto, não por função: quem está em duas funções conta uma vez, e o culto só
 * vale como confirmado se todas estiverem confirmadas. Rascunho ainda não pediu confirmação.
 */
export function confirmationCount(userId: string, events: WorshipEvent[]): { asked: number; confirmed: number } {
  let asked = 0;
  let confirmed = 0;
  for (const event of events) {
    const lines = event.members.filter((m) => m.userId === userId);
    if (event.status === 'DRAFT' || !lines.length) continue;
    asked += 1;
    if (lines.every((m) => m.status === 'CONFIRMED')) confirmed += 1;
  }
  return { asked, confirmed };
}

export const functionChangeText = (member: ScheduleMember) =>
  `Função mudou: ${member.previousInstrument} → ${member.instrument}. Aguardando nova confirmação.`;

/** Maior período aceito de uma vez: cada dia vira uma data bloqueada. */
export const MAX_PERIOD_DAYS = 90;

/** Todas as datas de `start` a `end`, inclusive. Para de contar logo depois do limite. */
export function datesBetween(start: string, end: string): string[] {
  const dates: string[] = [];
  for (let day = dayNumber(start); day <= dayNumber(end) && dates.length <= MAX_PERIOD_DAYS; day += 1) {
    dates.push(new Date(day * 86_400_000).toISOString().slice(0, 10));
  }
  return dates;
}

export interface DateRange {
  start: string;
  end: string;
  dates: string[];
  reason?: string;
  locked: boolean;
}

/** Datas seguidas, com o mesmo motivo e a mesma trava, viram um período só. */
export function groupDates(
  dates: string[],
  reasons: Record<string, string | undefined> = {},
  isLocked: (date: string) => boolean = () => false,
): DateRange[] {
  const ranges: DateRange[] = [];
  for (const date of [...new Set(dates)].sort()) {
    const reason = reasons[date] || undefined;
    const locked = isLocked(date);
    const last = ranges[ranges.length - 1];
    if (last && dayNumber(date) - dayNumber(last.end) === 1 && last.reason === reason && last.locked === locked) {
      last.end = date;
      last.dates.push(date);
    } else {
      ranges.push({ start: date, end: date, dates: [date], reason, locked });
    }
  }
  return ranges;
}

/** Situação da equipe contada por pessoa, com a frase "3 de 5 confirmados". */
export function teamProgress(members: ScheduleMember[]) {
  const statuses = byPerson(members).map(personStatus);
  const total = statuses.length;
  const confirmed = statuses.filter((s) => s === 'CONFIRMED').length;
  const declined = statuses.filter((s) => s === 'DECLINED').length;
  const text = total ? `${confirmed} de ${total} ${total === 1 ? 'confirmado' : 'confirmados'}` : 'Sem equipe';
  return { total, confirmed, declined, pending: total - confirmed - declined, text };
}
