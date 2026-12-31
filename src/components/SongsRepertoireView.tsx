import React, { useState } from 'react';
import { 
  Music, 
  Search, 
  Plus, 
  Pencil,
  Trash2,
  AudioLines,
  Guitar,
  Youtube,
  ChevronRight,
  X,
} from 'lucide-react';
import { Song } from '../types';
import { canonicalKey, formatKey } from '../services/musicKeys';
import { formatDuration, searchText } from '../services/songMedia';
import { SongCover } from './SongCover';
import { KeyOptions } from './KeyOptions';
import { cifraClubLink, safeHttpUrl } from '../services/cifraClub';
import { CifraClubButton } from './CifraClubButton';
import { MusicDiscoverySearch } from './MusicDiscoverySearch';

interface SongsRepertoireViewProps {
  songs: Song[];
  organizationId: string;
  /** Líder e administrador podem excluir. */
  canManage: boolean;
  /** Pode editar (liderança ou quem recebeu a permissão). Sem informar, segue canManage. */
  canEdit?: boolean;
  onOpenNewSong: () => void;
  onEditSong: (song: Song) => void;
  onSaveSong: (song: Song) => void | Promise<boolean>;
  onDeleteSong: (id: string) => boolean | Promise<boolean>;
  /** Músico na nuvem: sem cadastrar músicas. */
  readOnly?: boolean;
}

export const SongsRepertoireView: React.FC<SongsRepertoireViewProps> = ({
  songs,
  organizationId,
  canManage,
  canEdit = canManage,
  onOpenNewSong,
  onEditSong,
  onSaveSong,
  onDeleteSong,
  readOnly = false,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');
  const [selectedKey, setSelectedKey] = useState<string>('ALL');
  
  const [showSearch, setShowSearch] = useState(false);
  const [tab, setTab] = useState<'songs' | 'artists'>('songs');
  // Chave do artista escolhido na aba Artistas (nome sem acento e sem maiúsculas).
  const [artistKey, setArtistKey] = useState<string | null>(null);

  // No celular, a lista ou a ficha; no computador, as duas.
  const [mobileView, setMobileView] = useState<'list' | 'preview'>('list');

  // Música com os detalhes abertos
  const [selectedId, setSelectedId] = useState<string | null>(songs[0]?.id ?? null);
  // Lê sempre da lista, para a ficha refletir o que acabou de ser salvo.
  const selectedSong = songs.find((s) => s.id === selectedId) ?? songs[0] ?? null;

  // Extract all unique tags
  const allTags = Array.from(new Set(songs.flatMap(s => s.tags)));

  // Um artista por nome, mesmo escrito com ou sem acento e maiúsculas.
  const artists = new Map<string, { name: string; first: Song; count: number }>();
  for (const song of songs) {
    const key = searchText(song.artist);
    if (!key) continue;
    const artist = artists.get(key);
    if (artist) artist.count += 1;
    else artists.set(key, { name: song.artist.trim(), first: song, count: 1 });
  }
  const chosenArtist = artistKey ? artists.get(artistKey) : undefined;
  const filteredArtists = [...artists]
    .filter(([key]) => key.includes(searchText(searchQuery)))
    .sort(([, a], [, b]) => a.name.localeCompare(b.name, 'pt-BR'));

  const openArtist = (key: string) => {
    setArtistKey(key);
    setSearchQuery('');
    setSelectedTag('ALL');
    setSelectedKey('ALL');
    setTab('songs');
  };

  // Filter songs
  const filteredSongs = songs.filter(song => {
    if (chosenArtist && searchText(song.artist) !== artistKey) return false;
    if (selectedTag !== 'ALL' && !song.tags.includes(selectedTag)) return false;
    if (selectedKey !== 'ALL' && canonicalKey(song.defaultKey) !== selectedKey) return false;
    const q = searchText(searchQuery);
    return !q || [song.title, song.artist, ...song.tags].some((value) => searchText(value).includes(q));
  });

  const handleSelectSong = (song: Song) => {
    setSelectedId(song.id);
    setMobileView('preview');
  };

  const handleDelete = async (song: Song) => {
    if (await onDeleteSong(song.id)) setMobileView('list');
  };

  /** Ícones dos links que a música tem; o Cifra Club sempre existe (sem link, pesquisa). */
  const linkIcons = (song: Song) =>
    [
      { label: 'Abrir no Cifra Club', url: cifraClubLink(song, song.defaultKey), Icon: Guitar, color: 'text-amber-700' },
      { label: 'Abrir no YouTube', url: safeHttpUrl(song.youtubeUrl), Icon: Youtube, color: 'text-rose-700' },
      { label: 'Abrir no Spotify', url: safeHttpUrl(song.spotifyUrl), Icon: AudioLines, color: 'text-emerald-700' },
    ].filter((link) => link.url);

  const facts = selectedSong
    ? [
        { label: 'Tom original', value: selectedSong.defaultKey },
        { label: 'BPM', value: selectedSong.bpm },
        { label: 'Duração', value: selectedSong.durationSeconds && formatDuration(selectedSong.durationSeconds) },
        { label: 'Compasso', value: selectedSong.timeSignature },
      ].filter((fact) => fact.value)
    : [];
  const youtube = safeHttpUrl(selectedSong?.youtubeUrl);
  const spotify = safeHttpUrl(selectedSong?.spotifyUrl);
  const linkButton =
    'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition';

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="md:hidden">
          <h2 className="text-lg font-extrabold text-slate-900 tracking-tight">Repertório</h2>
          <p className="text-slate-500 text-xs mt-0.5">{songs.length} músicas</p>
        </div>

        {!readOnly && (
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              aria-expanded={showSearch}
              onClick={() => setShowSearch(!showSearch)}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-xs"
            >
              <Search className="w-4 h-4" />
              {showSearch ? 'Fechar busca' : 'Buscar online'}
            </button>
            {/* Flutuante: fica à mão mesmo no fim de um repertório longo. */}
            <button
              type="button"
              onClick={onOpenNewSong}
              aria-label="Nova música"
              className="fixed bottom-20 right-4 z-30 flex items-center gap-1.5 rounded-full bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-lg hover:bg-indigo-700 md:bottom-6 md:right-8"
            >
              <Plus className="w-4 h-4" />
              Música
            </button>
          </div>
        )}
      </div>

      {!readOnly && showSearch && (
        <MusicDiscoverySearch songs={songs} organizationId={organizationId} onAddSong={onSaveSong} />
      )}

      {/* Search & Filters */}
      <div className={`${mobileView === 'list' ? 'block' : 'hidden lg:block'} bg-white p-3 rounded-xl border border-slate-200 shadow-xs space-y-2.5`}>
        <div className="flex flex-col sm:flex-row gap-2.5">
          
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              placeholder={tab === 'artists' ? 'Nome do artista' : 'Título ou artista'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          <div className={`${tab === 'artists' ? 'hidden' : 'grid'} grid-cols-2 sm:flex items-center gap-2`}>
            <select
              aria-label="Filtrar por Tom Original"
              value={selectedKey}
              onChange={(e) => setSelectedKey(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">Todos os Tons</option>
              <KeyOptions prefix="Tom: " />
            </select>

            <select
              aria-label="Filtrar por Categoria"
              value={selectedTag}
              onChange={(e) => setSelectedTag(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">Todas Categorias</option>
              {allTags.map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

        </div>
      </div>

      <div className={`${mobileView === 'list' ? 'flex' : 'hidden lg:flex'} gap-1 rounded-2xl bg-slate-100 p-1`}>
        {([
          ['songs', 'Músicas', songs.length],
          ['artists', 'Artistas', artists.size],
        ] as const).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => {
              setTab(id);
              setArtistKey(null);
              setSearchQuery('');
            }}
            className={`min-h-10 flex-1 rounded-xl text-sm font-bold transition ${
              tab === id ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-700'
            }`}
          >
            {label} <span className="font-semibold opacity-75">{count}</span>
          </button>
        ))}
      </div>

      {/* Main Split Grid: catálogo à esquerda, detalhes à direita */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pb-16">
        
        {/* Songs List */}
        <div className={`${mobileView === 'list' ? 'block' : 'hidden lg:block'} lg:col-span-5 space-y-2.5`}>
          {tab === 'songs' && chosenArtist && (
            <button
              type="button"
              onClick={() => setArtistKey(null)}
              aria-label={`Tirar o filtro do artista ${chosenArtist.name}`}
              className="flex min-h-10 max-w-full items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 text-xs font-bold text-indigo-800"
            >
              <span className="truncate">Artista: {chosenArtist.name}</span>
              <X className="h-4 w-4 shrink-0" />
            </button>
          )}

          {tab === 'artists' &&
            filteredArtists.map(([key, artist]) => (
              <button
                key={key}
                type="button"
                onClick={() => openArtist(key)}
                className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-2.5 text-left shadow-xs hover:border-indigo-300"
              >
                <SongCover song={artist.first} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-slate-900">{artist.name}</span>
                  <span className="block text-xs text-slate-500">
                    {artist.count} {artist.count === 1 ? 'música' : 'músicas'}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            ))}
          {tab === 'artists' && filteredArtists.length === 0 && (
            <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs font-semibold text-slate-600">
              Nenhum artista encontrado.
            </p>
          )}

          {tab === 'songs' && filteredSongs.map((song) => (
            <div
              key={song.id}
              className={`relative flex items-center gap-3 rounded-2xl border p-2.5 shadow-xs transition ${
                selectedSong?.id === song.id
                  ? 'bg-indigo-50 border-indigo-500'
                  : 'bg-white border-slate-200 hover:border-indigo-300'
              }`}
            >
              <SongCover song={song} />
              <div className="min-w-0 flex-1">
                <h4 className="text-sm font-bold text-slate-900">
                  <button
                    type="button"
                    onClick={() => handleSelectSong(song)}
                    className="block w-full truncate text-left after:absolute after:inset-0 after:rounded-2xl"
                  >
                    {song.title}
                  </button>
                </h4>
                <p className="truncate text-xs text-slate-500">{song.artist}</p>
                <div className="relative z-10 -ml-1.5 mt-0.5 flex w-fit items-center">
                  {linkIcons(song).map(({ label, url, Icon, color }) => (
                    <a
                      key={label}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${label}: ${song.title}`}
                      title={label}
                      className={`rounded-lg p-1.5 hover:bg-slate-100 ${color}`}
                    >
                      <Icon className="h-4 w-4" />
                    </a>
                  ))}
                </div>
              </div>
              <span
                title={formatKey(song.defaultKey)}
                className="shrink-0 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-black text-indigo-800"
              >
                {song.defaultKey}
              </span>
            </div>
          ))}

          {tab === 'songs' && filteredSongs.length === 0 && (
            <div className="p-8 text-center border border-dashed border-slate-300 rounded-2xl bg-white space-y-2">
              <Music className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-xs font-semibold text-slate-600">Nenhuma música encontrada.</p>
              {!readOnly && (
                <button
                  onClick={onOpenNewSong}
                  className="text-xs text-indigo-600 font-bold hover:underline"
                >
                  + Cadastrar nova música
                </button>
              )}
            </div>
          )}
        </div>

        {/* Detalhes da música selecionada */}
        <div className={`${mobileView === 'preview' ? 'block' : 'hidden lg:block'} lg:col-span-7`}>
          {selectedSong ? (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-4 sticky top-20 shadow-xs">
              
              {/* Mobile back button */}
              <div className="lg:hidden flex items-center justify-between pb-2 border-b border-slate-100">
                <button
                  onClick={() => setMobileView('list')}
                  className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center space-x-1"
                >
                  <span>← Voltar para lista</span>
                </button>
              </div>

              {/* Ficha da música */}
              <div className="flex items-center gap-3">
                <SongCover song={selectedSong} className="h-20 w-20" />
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-slate-900 break-words">{selectedSong.title}</h3>
                  <p className="text-xs text-slate-500 font-medium break-words">{selectedSong.artist}</p>
                </div>
              </div>

              <dl className="flex flex-wrap gap-2">
                {facts.map((fact) => (
                  <div key={fact.label} className="min-w-20 flex-1 rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2">
                    <dt className="text-[11px] font-semibold text-slate-600">{fact.label}</dt>
                    <dd className="text-xl font-black text-indigo-700">{fact.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-[11px] text-slate-500">Tom: {formatKey(selectedSong.defaultKey)}</p>

              <div className="flex flex-wrap items-center gap-2">
                <CifraClubButton song={selectedSong} tone={selectedSong.defaultKey} className="px-3 py-1.5 text-xs" />
                {youtube && (
                  <a href={youtube} target="_blank" rel="noreferrer" className={`${linkButton} border-rose-200 bg-rose-50 text-rose-700`}>
                    <Youtube className="h-3.5 w-3.5" /> YouTube
                  </a>
                )}
                {spotify && (
                  <a href={spotify} target="_blank" rel="noreferrer" className={`${linkButton} border-emerald-200 bg-emerald-50 text-emerald-700`}>
                    <AudioLines className="h-3.5 w-3.5" /> Spotify
                  </a>
                )}
              </div>

              {(selectedSong.tags.length > 0 || selectedSong.technicalNotes) && (
                <dl className="space-y-3 border-t border-slate-100 pt-3 text-xs">
                  {selectedSong.tags.length > 0 && (
                    <div>
                      <dt className="font-semibold text-slate-500">Tags</dt>
                      <dd className="mt-0.5 text-slate-800">{selectedSong.tags.join(', ')}</dd>
                    </div>
                  )}
                  {selectedSong.technicalNotes && (
                    <div>
                      <dt className="font-semibold text-slate-500">Observações de arranjo</dt>
                      <dd className="mt-0.5 whitespace-pre-wrap break-words leading-relaxed text-slate-800">
                        {selectedSong.technicalNotes}
                      </dd>
                    </div>
                  )}
                </dl>
              )}

              {canEdit && (
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5">
                  <button
                    onClick={() => onEditSong(selectedSong)}
                    className="flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition touch-manipulation"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Editar
                  </button>
                  {canManage && (
                    <button
                      onClick={() => handleDelete(selectedSong)}
                      className="ml-auto flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 transition touch-manipulation"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Excluir
                    </button>
                  )}
                </div>
              )}

            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center shadow-xs">
              <Music className="w-12 h-12 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-600">Selecione uma música da lista para ver os detalhes.</p>
            </div>
          )}
        </div>

      </div>

    </div>
  );
};
