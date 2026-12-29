// Montagem manual da equipe: disponibilidade, histórico recente e escolhas. Funções puras.
import type { InstrumentType, ScheduleMember, User, WorshipEvent } from '../types';
import { blockReason, weekDayKey } from './autoSchedule';

/** Dias para trás que contam em "quantas vezes serviu". */
export const RECENT_DAYS = 60;

export interface Choice {
  userId: string;
  instruments: InstrumentType[];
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
    let next = 0;
    members = members.flatMap((m) => {
      if (m.userId !== userId || chosen.includes(m.instrument)) return [m];
      return next < missing.length ? [changeFunction(m, missing[next++], started)] : [];
    });
    members = [
      ...members,
      ...missing.slice(next).map((instrument): ScheduleMember => ({ ...ids(), userId, user, instrument, status: 'PENDING' })),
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
      return loses ? [`${old.user.name} deixa de ser ${old.instrument}: a resposta e o link dessa função se perdem.${request}`] : [];
    }
    if (now.instrument === old.instrument) return [];
    const again = !started && old.status !== 'PENDING' ? ' A presença volta para Pendente e será preciso confirmar de novo.' : '';
    return again || request ? [`${old.user.name}: ${old.instrument} → ${now.instrument}.${again}${request}`] : [];
  });
}

export const functionChangeText = (member: ScheduleMember) =>
  `Função mudou: ${member.previousInstrument} → ${member.instrument}. Aguardando nova confirmação.`;
