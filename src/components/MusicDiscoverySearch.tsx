import React, { useEffect, useMemo, useState } from 'react';
import { newId } from '../services/ids';
import { ExternalLink, Loader2, Plus, Search, Youtube } from 'lucide-react';
import { Song } from '../types';
import { MusicSearchHealth, UnifiedMusicResult } from '../types/musicSearch';
import { AddSongDialog } from './AddSongDialog';
import { CifraClubButton } from './CifraClubButton';
import { safeCoverUrl, toSeconds } from '../services/songMedia';
import { MusicSearchApiError, fetchMusicSearchHealth, searchUnifiedMusic } from '../services/musicSearchApi';

interface MusicDiscoverySearchProps {
  songs: Song[];
  organizationId: string;
  onAddSong: (song: Song) => void | Promise<boolean>;
}

export const MusicDiscoverySearch: React.FC<MusicDiscoverySearchProps> = ({
  songs,
  organizationId,
  onAddSong,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<UnifiedMusicResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [all, setAll] = useState(false);
  const [noGospel, setNoGospel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<MusicSearchHealth | null>(null);
  const [addedKeys, setAddedKeys] = useState<string[]>([]);
  const [confirming, setConfirming] = useState<UnifiedMusicResult | null>(null);

  useEffect(() => {
    fetchMusicSearchHealth().then(setHealth).catch(() => setHealth({ spotify: false, youtube: false }));
  }, []);

  const existingKeys = useMemo(
    () => new Set(songs.map((song) => `${song.title.trim().toLowerCase()}::${song.artist.trim().toLowerCase()}`)),
    [songs],
  );

  const handleSearch = (event: React.FormEvent) => {
    event.preventDefault();
    void runSearch(all);
  };

  const runSearch = async (showAll: boolean) => {
    const q = query.trim();
    if (!q) return;

    setLoading(true);
    setError(null);
    try {
      const payload = await searchUnifiedMusic(q, undefined, showAll);
      setResults(payload.results);
      setNoGospel(!showAll && payload.gospel === false && payload.results.length > 0);
      if (payload.results.length === 0) {
        setError('Nenhum resultado encontrado no Spotify para esta busca.');
      }
    } catch (err) {
      setResults([]);
      if (err instanceof MusicSearchApiError) {
        setError(err.message);
      } else {
        setError('Não foi possível concluir a busca. Tente novamente.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (item: UnifiedMusicResult, key: string, cifraClubUrl?: string) => {
    const newSong: Song = {
      id: newId('sng'),
      organizationId,
      title: item.title,
      artist: item.artist,
      defaultKey: key,
      cifraClubUrl,
      youtubeUrl: item.youtube.url,
      spotifyUrl: item.spotify.url,
      coverUrl: safeCoverUrl(item.cover),
      durationSeconds: toSeconds(item.duration_ms),
      tags: ['Descoberta'],
      updatedAt: new Date().toISOString(),
    };
    if ((await onAddSong(newSong)) === false) return false;
    setAddedKeys((prev) => [...prev, resultKey(item)]);
    setConfirming(null);
    return true;
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <div className="mb-3">
        <h3 className="text-sm font-extrabold text-slate-900">Buscar música (Spotify, Cifra Club e YouTube)</h3>
        <p className="mt-0.5 text-xs text-slate-500">
          Digite o nome da música, do artista ou ambos. Os 5 melhores resultados do Spotify ganham links do Cifra Club e do YouTube.
        </p>
      </div>

      {health && !health.spotify && (
        <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
          Configure SPOTIFY_CLIENT_ID e SPOTIFY_CLIENT_SECRET no arquivo .env.local e reinicie o servidor para ativar a busca.
        </p>
      )}

      <form onSubmit={handleSearch} className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Digite o nome da música ou artista..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Buscar
        </button>
      </form>

      <label className="mt-2 flex min-h-10 items-center gap-2 text-xs font-semibold text-slate-700">
        <input
          type="checkbox"
          checked={all}
          disabled={loading}
          onChange={(e) => {
            setAll(e.target.checked);
            void runSearch(e.target.checked);
          }}
          className="h-4 w-4"
        />
        Mostrar também músicas que não são gospel
      </label>
      {noGospel && !loading && (
        <p className="mt-1 text-xs text-slate-500">Não achamos gospel com esse nome; estes são todos os resultados.</p>
      )}

      {error && (
        <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
          {error}
        </p>
      )}

      {results.length > 0 && (
        <div className="mt-4 grid grid-cols-1 gap-3 xl:grid-cols-2">
          {results.map((item) => {
            const key = resultKey(item);
            const already =
              existingKeys.has(`${item.title.trim().toLowerCase()}::${item.artist.trim().toLowerCase()}`) ||
              addedKeys.includes(key);

            return (
              <article
                key={item.spotify.id}
                className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 sm:flex-row"
              >
                {item.cover ? (
                  <img
                    src={item.cover}
                    alt={`Capa de ${item.title}`}
                    className="h-24 w-24 shrink-0 rounded-xl object-cover shadow-xs sm:h-28 sm:w-28"
                  />
                ) : (
                  <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-slate-200 text-slate-400 sm:h-28 sm:w-28">
                    <Search className="h-6 w-6" />
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-2">
                  <div>
                    <h4 className="truncate text-sm font-extrabold text-slate-900">{item.title}</h4>
                    <p className="truncate text-xs font-semibold text-slate-600">{item.artist}</p>
                    {item.album && <p className="truncate text-[11px] text-slate-400">{item.album}</p>}
                  </div>

                  <iframe
                    title={`Spotify — ${item.title}`}
                    src={`${item.spotify.embed_url}?utm_source=generator&theme=0`}
                    width="100%"
                    height="80"
                    allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                    loading="lazy"
                    className="w-full overflow-hidden rounded-xl border-0"
                  />

                  <div className="flex flex-wrap gap-1.5">
                    <a
                      href={item.spotify.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800"
                    >
                      Abrir no Spotify
                      <ExternalLink className="h-3 w-3" />
                    </a>

                    <CifraClubButton
                      song={{ artist: item.artist, title: item.title, cifraClubUrl: item.cifra.url }}
                    />

                    <a
                      href={item.youtube.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-800"
                    >
                      <Youtube className="h-3 w-3" />
                      {item.youtube.found ? 'Assistir no YouTube' : 'Buscar no YouTube'}
                    </a>
                  </div>

                  {!item.youtube.found && (
                    <p className="text-[11px] font-semibold text-rose-700">▶ Vídeo não encontrado — abrimos a pesquisa no YouTube.</p>
                  )}

                  {item.youtube.found && item.youtube.video_id && (
                    <iframe
                      title={`YouTube — ${item.title}`}
                      src={`https://www.youtube.com/embed/${item.youtube.video_id}`}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      loading="lazy"
                      className="aspect-video w-full rounded-xl border-0"
                    />
                  )}

                  <button
                    type="button"
                    disabled={already}
                    onClick={() => setConfirming(item)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {already ? 'Já no repertório' : 'Adicionar ao repertório'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {confirming && (
        <AddSongDialog
          item={confirming}
          onClose={() => setConfirming(null)}
          onSave={(key, url) => handleSave(confirming, key, url)}
        />
      )}
    </section>
  );
};

function resultKey(item: UnifiedMusicResult): string {
  return item.spotify.id;
}
