import { Song } from '../types';
import { keyFromA, noteFromA } from './musicKeys';
import { cleanTitle } from './songTitle';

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

/** Um link de pesquisa (?q=) ou de artista não é a página de uma música: não recebe tom. */
function isSongPage(url: URL): boolean {
  return !url.searchParams.has('q') && url.pathname.split('/').filter(Boolean).length >= 2;
}

/** Tom que o link colado já traz em "#key=N" (semitons a partir de Lá). */
export function keyFromCifraLink(value: string): string | undefined {
  const href = safeCifraClubUrl(value);
  if (!href) return undefined;
  const key = new URLSearchParams(new URL(href).hash.slice(1)).get('key');
  return key && /^\d{1,2}$/.test(key) ? noteFromA(Number(key)) : undefined;
}

/**
 * Link salvo da música ou, sem ele, a pesquisa do Cifra Club por artista e título.
 * Com o tom, o link salvo ganha "?capo=0&keyShape=N#key=N" (semitons a partir de Lá): a cifra abre no tom
 * e, com o desenho dos acordes no mesmo tom, sem capotraste.
 * Os parâmetros não são documentados pelo Cifra Club: se deixarem de valer, a cifra abre como está salva.
 */
export function cifraClubLink(song: Pick<Song, 'artist' | 'title' | 'cifraClubUrl'>, key?: string): string {
  const saved = safeCifraClubUrl(song.cifraClubUrl);
  if (!saved) {
    const query = [song.artist, cleanTitle(song.title ?? '')].map((part) => part?.trim()).filter(Boolean).join(' ');
    return `https://www.cifraclub.com.br/?q=${encodeURIComponent(query)}`;
  }
  const semitones = keyFromA(key);
  const url = new URL(saved);
  if (semitones === undefined || !isSongPage(url)) return saved;
  // Tira o que vier no link salvo, para os três saírem sempre na mesma ordem.
  for (const name of ['capo', 'keyShape']) url.searchParams.delete(name);
  url.searchParams.set('capo', '0');
  url.searchParams.set('keyShape', String(semitones));
  const params = new URLSearchParams(url.hash.slice(1));
  params.set('key', String(semitones));
  url.hash = params.toString();
  return url.href;
}
