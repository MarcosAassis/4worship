import { CifraRef } from '../../../src/types/musicSearch';

export interface CifraProvider {
  findCifra(artist: string, song: string): Promise<CifraRef>;
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** Fixo: o que vem do Spotify entra só no caminho, já reduzido a letras, números e hífen. */
const SITE = 'https://www.cifraclub.com.br';
const MAX_PAGES = 4;
const TIMEOUT_MS = 2500;
const TOTAL_MS = 4000;

const NOISE = /ao vivo|\blive\b|\bfeat\b|\bft\b|\bpart\b|participa|ac[uú]stic|playback|vers[aã]o|remaster|\bbonus\b/i;

/** "Ousado Amor (Ao Vivo)", "Leão - Ao Vivo" e "Fé feat. Fulano" viram só o nome da música. */
export function cleanTitle(title: string): string {
  return title
    .replace(/[([][^)\]]*[)\]]/g, (part) => (NOISE.test(part) ? ' ' : part))
    .split(/\s[-–—]\s/)
    .filter((part, index) => index === 0 || !NOISE.test(part))
    .join(' - ')
    .replace(/\s(feat|ft|part)\b\.?\s.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/&/g, ' e ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Endereços prováveis da cifra, do mais fiel ao mais simples. */
export function cifraCandidates(artist: string, song: string): string[] {
  const title = cleanTitle(song);
  const titles = [title, title.replace(/[([][^)\]]*[)\]]/g, ' '), title.split(/\s[-–—]\s/)[0]];
  const artists = [artist, artist.split(/\s*(?:,|&|\bfeat\b\.?)\s*/i)[0]];
  const pages = artists.flatMap((a) =>
    titles.map((t) => (slug(a) && slug(t) ? `${SITE}/${slug(a)}/${slug(t)}/` : '')),
  );
  return [...new Set(pages.filter(Boolean))].slice(0, MAX_PAGES);
}

/**
 * Cifra Club não tem API pública. Aqui só se confere se o endereço provável da música existe:
 * pede o cabeçalho da página, sem ler o conteúdo. Sem confirmação, devolve a pesquisa.
 */
export class CifraClubSearchProvider implements CifraProvider {
  constructor(private fetchImpl: FetchLike = fetch) {}

  async findCifra(artist: string, song: string): Promise<CifraRef> {
    const query = [artist, song].filter(Boolean).join(' ').trim();
    const searchUrl = `${SITE}/?q=${encodeURIComponent(query)}`;
    const page = await this.findPage(cifraCandidates(artist, song));
    return { found: Boolean(page), title: song, artist, url: page ?? searchUrl, search_url: searchUrl };
  }

  private async findPage(pages: string[]): Promise<string | undefined> {
    const deadline = Date.now() + TOTAL_MS;
    try {
      for (const page of pages) {
        const left = deadline - Date.now();
        if (left <= 0) break;
        const status = await this.status(page, Math.min(left, TIMEOUT_MS));
        if (status === 200) return page;
        // Redirecionamento ou 404: não existe. Qualquer outra resposta é recusa do site: não insiste.
        if (status !== 404 && (status < 300 || status >= 400)) break;
      }
    } catch {
      // Sem rede ou demorou demais.
    }
    return undefined;
  }

  private async status(url: string, timeout: number): Promise<number> {
    const init: RequestInit = { redirect: 'manual', signal: AbortSignal.timeout(timeout) };
    let response = await this.fetchImpl(url, { ...init, method: 'HEAD' });
    if (response.status === 405 || response.status === 501) {
      response = await this.fetchImpl(url, { ...init, method: 'GET' });
      await response.body?.cancel();
    }
    return response.status;
  }
}
