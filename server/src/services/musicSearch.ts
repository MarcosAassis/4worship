import { MusicSearchResponse, UnifiedMusicResult } from '../../../src/types/musicSearch';
import { MemoryCache } from './cache';
import { CifraProvider, CifraClubSearchProvider } from './cifra';
import {
  scoreQueryAgainstTrack,
  trackDedupeKey,
} from './musicMatching';
import { isGospel, matchesQuery } from './gospel';
import { SpotifyService, SpotifyTrack, SpotifyUnavailableError } from './spotify';
import { YoutubeProvider, YoutubeService } from './youtube';

const RESULT_LIMIT = 5;
const SPOTIFY_FETCH_LIMIT = 10;

export { SpotifyUnavailableError };

export class MusicSearchService {
  constructor(
    private spotify: SpotifyService,
    private cifra: CifraProvider,
    private youtube: YoutubeProvider,
    private cache = new MemoryCache(),
  ) {}

  static fromEnv(): MusicSearchService {
    return new MusicSearchService(
      new SpotifyService(),
      new CifraClubSearchProvider(),
      new YoutubeService(),
    );
  }

  isSpotifyConfigured(): boolean {
    return this.spotify.isConfigured();
  }

  isYoutubeConfigured(): boolean {
    return this.youtube instanceof YoutubeService ? this.youtube.isConfigured() : false;
  }

  /** Só gospel: primeiro quem tem o nome pesquisado; sem nenhum, os parecidos. */
  async search(query: string, artists: string[] = []): Promise<MusicSearchResponse> {
    const q = query.trim();
    const cacheKey = `music:${q.toLowerCase()}:${artists.join('|').toLowerCase()}`;
    const cached = this.cache.get<MusicSearchResponse>(cacheKey);
    if (cached) return cached;

    const tracks = await this.gospelTracks(q, artists);
    const ranked = rankAndDedupe(tracks, q).slice(0, RESULT_LIMIT);

    const results = await Promise.all(ranked.map((track) => this.enrich(track)));
    const payload: MusicSearchResponse = { query: q, results };
    this.cache.set(cacheKey, payload);
    return payload;
  }

  private async gospelTracks(q: string, artists: string[]): Promise<SpotifyTrack[]> {
    // A segunda pesquisa puxa o gospel para dentro dos resultados; ela pode falhar sem problema.
    const [plain, hinted] = await Promise.all([
      this.spotify.searchTracks(q, SPOTIFY_FETCH_LIMIT),
      this.spotify.searchTracks(`${q} gospel`, SPOTIFY_FETCH_LIMIT).catch(() => []),
    ]);
    let found = [...plain, ...hinted].filter((t) => isGospel(t, artists));
    for (const variant of found.length ? [] : similarQueries(q)) {
      const tracks = await this.spotify.searchTracks(`${variant} gospel`, SPOTIFY_FETCH_LIMIT);
      found = tracks.filter((t) => isGospel(t, artists));
      if (found.length) return found;
    }
    const exact = found.filter((t) => matchesQuery(t, q));
    return exact.length ? exact : found;
  }

  private async enrich(track: RankedTrack): Promise<UnifiedMusicResult> {
    const [cifra, youtube] = await Promise.all([
      this.cifra.findCifra(track.artist, track.name).catch(() => ({
        found: false,
        title: track.name,
        artist: track.artist,
        url: `https://www.cifraclub.com.br/?q=${encodeURIComponent(`${track.artist} ${track.name}`)}`,
        search_url: `https://www.cifraclub.com.br/?q=${encodeURIComponent(`${track.artist} ${track.name}`)}`,
      })),
      this.youtube.findVideo(track.artist, track.name).catch(() => ({
        found: false,
        video_id: null,
        url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${track.artist} ${track.name}`)}`,
        thumbnail: null,
      })),
    ]);

    return {
      title: track.name,
      artist: track.artist,
      album: track.album,
      cover: track.cover,
      duration_ms: track.durationMs,
      spotify: {
        id: track.id,
        url: track.url,
        embed_url: track.embedUrl,
        preview_url: track.previewUrl,
      },
      cifra,
      youtube,
      match_score: track.queryScore,
    };
  }
}

/** Nomes parecidos: sem a última palavra, sem a primeira e só a palavra mais longa. */
export function similarQueries(query: string): string[] {
  const words = query.trim().split(/\s+/);
  const longest = [...words].sort((a, b) => b.length - a.length)[0] ?? '';
  const variants = words.length > 1
    ? [words.slice(0, -1).join(' '), words.slice(1).join(' '), longest]
    : // Uma palavra só: tira o fim, para pegar plural e erro de digitação.
      longest.length > 4 ? [longest.slice(0, -1), longest.slice(0, -2)] : [];
  return [...new Set(variants.filter((v) => v.length > 2 && v !== query.trim()))];
}

interface RankedTrack extends SpotifyTrack {
  queryScore: number;
}

function rankAndDedupe(tracks: SpotifyTrack[], query: string): RankedTrack[] {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const ranked: RankedTrack[] = [];

  for (const track of tracks) {
    if (!track?.id || seenIds.has(track.id)) continue;
    const key = trackDedupeKey(track.name, track.artist);
    if (seenKeys.has(key)) continue;
    seenIds.add(track.id);
    seenKeys.add(key);
    ranked.push({
      ...track,
      queryScore: scoreQueryAgainstTrack(query, track.name, track.artist),
    });
  }

  return ranked.sort((a, b) => {
    const exactDelta = Number(b.queryScore >= 0.95) - Number(a.queryScore >= 0.95);
    if (exactDelta !== 0) return exactDelta;
    return b.queryScore - a.queryScore;
  });
}
