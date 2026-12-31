import { Song } from '../types';
import { keyFromA } from './musicKeys';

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

/**
 * Link salvo da música ou, sem ele, a pesquisa do Cifra Club por artista e título.
 * Com o tom, o link salvo ganha "#key=N" (semitons a partir de Lá) para a cifra abrir nele.
 * O parâmetro não é documentado pelo Cifra Club: se deixar de valer, a cifra abre no tom original.
 */
export function cifraClubLink(song: Pick<Song, 'artist' | 'title' | 'cifraClubUrl'>, key?: string): string {
  const saved = safeCifraClubUrl(song.cifraClubUrl);
  if (!saved) {
    const query = [song.artist, song.title].map((part) => part?.trim()).filter(Boolean).join(' ');
    return `https://www.cifraclub.com.br/?q=${encodeURIComponent(query)}`;
  }
  const semitones = keyFromA(key);
  if (semitones === undefined) return saved;
  const url = new URL(saved);
  const params = new URLSearchParams(url.hash.slice(1));
  params.set('key', String(semitones));
  url.hash = params.toString();
  return url.href;
}
