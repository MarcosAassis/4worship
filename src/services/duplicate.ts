// Duplicar escala: o que vem da original e as datas sugeridas para a cópia.
import type { User, WorshipEvent } from '../types';
import { heldInstruments, type Choice } from './roster';

const DAY = 86_400_000;
const toDay = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY;

export const addDays = (date: string, days: number) =>
  new Date((toDay(date) + days) * DAY).toISOString().slice(0, 10);

export const daysBetween = (from: string, to: string) => toDay(to) - toDay(from);

/** O mesmo dia da semana, na primeira semana seguinte que ainda não passou. */
export function nextCopyDate(date: string, today: string): string {
  const weeks = Math.max(1, Math.ceil(daysBetween(date, today) / 7));
  return addDays(date, weeks * 7);
}

/** A equipe e as funções de cada um, sem quem já saiu do grupo. Respostas e faltas não vêm. */
export function copyChoices(source: WorshipEvent, users: User[]): Choice[] {
  return [...new Set(source.members.map((m) => m.userId))]
    .filter((userId) => users.some((u) => u.id === userId && !u.removedAt))
    .map((userId) => ({ userId, instruments: heldInstruments(source, userId) }));
}
