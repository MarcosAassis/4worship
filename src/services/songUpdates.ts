import { Song, WorshipEvent } from '../types';

/** Data local no formato YYYY-MM-DD, o mesmo das escalas. */
export function todayIso(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Leva a música editada para as escalas de hoje em diante, mantendo o tom, o solista,
 * a ordem e as observações de cada culto. Escalas passadas ficam como foram tocadas.
 */
export function applySongToEvents(events: WorshipEvent[], song: Song, today: string): WorshipEvent[] {
  return events.map((event) => {
    if (event.date < today || !event.setlist.some((item) => item.songId === song.id)) return event;
    return {
      ...event,
      setlist: event.setlist.map((item) => (item.songId === song.id ? { ...item, song } : item)),
    };
  });
}
