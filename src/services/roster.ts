// Montagem manual da equipe: disponibilidade, histórico recente e escolhas. Funções puras.
import type { InstrumentType, ScheduleMember, User, WorshipEvent } from '../types';
import { blockReason, weekDayKey } from './autoSchedule';

/** Dias para trás que contam em "quantas vezes serviu". */
export const RECENT_DAYS = 60;

export interface Choice {
  userId: string;
  /** '' enquanto a função não foi escolhida. */
  instruments: (InstrumentType | '')[];
}

export const heldInstruments = (event: WorshipEvent, userId: string): InstrumentType[] =>
  event.members.filter((m) => m.userId === userId).map((m) => m.instrument);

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
  if (user.blockedDates.includes(event.date)) return { text, detail: user.blockedReasons?.[event.date] };
  const key = weekDayKey(event.date, event.time);
  const slot = user.weeklyAvailability.find((s) => s.day === key && !s.available);
  return { text, detail: slot?.notes };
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

/** Linhas novas a partir das escolhas, sem repetir pessoa e função que a escala já tem. */
export function choiceMembers(
  choices: Choice[],
  users: User[],
  event: WorshipEvent,
  ids: () => { id: string; token: string },
): ScheduleMember[] {
  return choices.flatMap(({ userId, instruments }) => {
    const user = users.find((u) => u.id === userId && !u.removedAt);
    if (!user) return [];
    const held = heldInstruments(event, userId);
    return [...new Set(instruments)].flatMap((instrument): ScheduleMember[] =>
      instrument && !held.includes(instrument)
        ? [{ ...ids(), userId, user, instrument, status: 'PENDING' }]
        : [],
    );
  });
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

export const functionChangeText = (member: ScheduleMember) =>
  `Função mudou: ${member.previousInstrument} → ${member.instrument}. Aguardando nova confirmação.`;
