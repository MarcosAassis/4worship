// Ensaio da escala: dia obrigatório, horário e local opcionais.
import type { WorshipEvent } from '../types';
import { formatDate } from './dates';

export type Rehearsal = Pick<WorshipEvent, 'rehearsalDate' | 'rehearsalTime' | 'rehearsalLocation'>;

/** "qui., 31/12/2026 às 19:30 · Salão"; null quando a escala não tem ensaio. */
export function rehearsalLabel(event: Rehearsal): string | null {
  if (!event.rehearsalDate) return null;
  const time = event.rehearsalTime ? ` às ${event.rehearsalTime}` : '';
  const place = event.rehearsalLocation?.trim();
  return `${formatDate(event.rehearsalDate)}${time}${place ? ` · ${place}` : ''}`;
}

/** Sem o dia, o resto não é gravado. */
export const missingRehearsalDate = (event: Rehearsal) =>
  !event.rehearsalDate && Boolean(event.rehearsalTime || event.rehearsalLocation?.trim());

/** Só um alerta: ensaio depois do culto pode ser engano, mas é aceito. */
export const rehearsalAfterEvent = (event: Rehearsal & { date: string }) =>
  Boolean(event.rehearsalDate && event.date && event.rehearsalDate > event.date);
