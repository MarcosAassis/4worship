import { Song } from '../types';

/** Devolve o link somente se for http ou https; qualquer outro esquema é descartado. */
export function safeHttpUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** Aceita o link somente se for do Cifra Club (cifraclub.com.br ou um subdomínio). */
export function safeCifraClubUrl(value?: string): string | undefined {
  const href = safeHttpUrl(value);
  if (!href) return undefined;
  const host = new URL(href).hostname;
  return host === 'cifraclub.com.br' || host.endsWith('.cifraclub.com.br') ? href : undefined;
}

/** Link salvo da música ou, sem ele, a pesquisa do Cifra Club por artista e título. */
export function cifraClubLink(song: Pick<Song, 'artist' | 'title' | 'cifraClubUrl'>): string {
  const query = [song.artist, song.title].map((part) => part?.trim()).filter(Boolean).join(' ');
  return safeCifraClubUrl(song.cifraClubUrl) ?? `https://www.cifraclub.com.br/?q=${encodeURIComponent(query)}`;
}
