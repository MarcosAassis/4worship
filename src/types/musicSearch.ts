export interface SpotifyTrackRef {
  id: string;
  url: string;
  embed_url: string;
  preview_url: string | null;
}

export interface CifraRef {
  found: boolean;
  title: string;
  artist: string;
  url: string;
  search_url: string;
}

export interface YoutubeRef {
  found: boolean;
  video_id: string | null;
  url: string;
  thumbnail: string | null;
  title?: string;
  channel?: string;
}

export interface UnifiedMusicResult {
  title: string;
  artist: string;
  album: string;
  cover: string | null;
  /** Ausente em servidores ainda não atualizados. */
  duration_ms?: number | null;
  spotify: SpotifyTrackRef;
  cifra: CifraRef;
  youtube: YoutubeRef;
  match_score: number;
}

export interface MusicSearchResponse {
  query: string;
  results: UnifiedMusicResult[];
  /** true quando os resultados vieram só do gênero gospel. */
  gospel?: boolean;
}

export interface MusicSearchErrorBody {
  error: string;
  message: string;
}

export interface MusicSearchHealth {
  ok?: boolean;
  spotify: boolean;
  youtube: boolean;
  /** Pagamento configurado no servidor. */
  billing?: boolean;
  /** Períodos com preço configurado, por plano. */
  billingPeriods?: Partial<Record<'up_to_25' | 'unlimited', string[]>>;
  resend?: boolean;
  /** live: envia de verdade; simulated: nada sai; disabled: o servidor recusa o envio. */
  emailSending?: 'live' | 'simulated' | 'disabled';
  /** Convites enviados com login. */
  inviteEmail?: 'live' | 'simulated' | 'disabled';
  fromEmail?: string;
}
