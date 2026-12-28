export const DEFAULT_TIME_ZONE = 'America/Sao_Paulo';

/** Agora no fuso dado, como "AAAA-MM-DD HH:MM". */
export function nowIn(timeZone: string = DEFAULT_TIME_ZONE, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(now);
}

export const todayIn = (timeZone?: string, now?: Date) => nowIn(timeZone, now).slice(0, 10);

export const hasStarted = (event: { date: string; time: string }, timeZone?: string, now?: Date) =>
  `${event.date} ${event.time}` <= nowIn(timeZone, now);

export function formatDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return iso;
  return new Date(year, month - 1, day).toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}
