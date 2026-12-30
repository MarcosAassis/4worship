/** Capa, duração e apresentação de músicas e datas. */

/** Só o CDN de capas do Spotify: outro endereço deixaria rastrear quem abre o repertório. */
export function safeCoverUrl(value?: unknown): string | undefined {
  return typeof value === 'string' && /^https:\/\/i\.scdn\.co\/image\/[A-Za-z0-9]{1,100}$/.test(value)
    ? value
    : undefined;
}

export const isDuration = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 7200;

export function toSeconds(milliseconds?: number | null): number | undefined {
  const seconds = Math.round((milliseconds ?? 0) / 1000);
  return isDuration(seconds) ? seconds : undefined;
}

export const formatDuration = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** "4:30" em segundos; o que não for minutos:segundos devolve undefined. */
export function parseDuration(text: string): number | undefined {
  const match = /^(\d{1,3}):([0-5]\d)$/.exec(text.trim());
  if (!match) return undefined;
  const seconds = Number(match[1]) * 60 + Number(match[2]);
  return isDuration(seconds) ? seconds : undefined;
}

/** "Hoje", "Amanhã", "Em 5 dias", "Há 2 dias". As duas datas no formato AAAA-MM-DD. */
export function relativeDay(date: string, today: string): string {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  if (Number.isNaN(days)) return '';
  if (days === 0) return 'Hoje';
  if (days === 1) return 'Amanhã';
  if (days === -1) return 'Ontem';
  return days > 0 ? `Em ${days} dias` : `Há ${-days} dias`;
}

/** Iniciais de até duas palavras do nome, sem o "(Você)". */
export const initials = (name: string) =>
  name
    .replace(/\(.*?\)/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

/** Para buscar sem diferenciar acento nem maiúscula. */
export const searchText = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Move um item para outra posição; índices fora da lista não mudam nada. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com']);

/** Id do vídeo, somente de endereço do YouTube e no formato de 11 caracteres. */
export function youtubeVideoId(value?: string): string | undefined {
  let url: URL;
  try {
    url = new URL((value ?? '').trim());
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
  const path = url.pathname.split('/');
  const id =
    url.hostname === 'youtu.be'
      ? path[1]
      : !YOUTUBE_HOSTS.has(url.hostname)
        ? undefined
        : url.pathname === '/watch'
          ? url.searchParams.get('v')
          : ['embed', 'shorts', 'live'].includes(path[1])
            ? path[2]
            : undefined;
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : undefined;
}

/** Lista temporária do YouTube com os vídeos na ordem recebida (o YouTube aceita até 50). */
export function youtubePlaylist(links: (string | undefined)[]): { url: string; count: number } | undefined {
  const ids = links.flatMap((link) => youtubeVideoId(link) ?? []).slice(0, 50);
  return ids.length
    ? { url: `https://www.youtube.com/watch_videos?video_ids=${ids.join(',')}`, count: ids.length }
    : undefined;
}
