import React, { useState } from 'react';
import { 
  Music, 
  Search, 
  Plus, 
  Pencil,
  Trash2
} from 'lucide-react';
import { Song } from '../types';
import { canonicalKey, formatKey } from '../services/musicKeys';
import { KeyOptions } from './KeyOptions';
import { safeCifraClubUrl, safeHttpUrl } from '../services/cifraClub';
import { CifraClubButton } from './CifraClubButton';
import { MusicDiscoverySearch } from './MusicDiscoverySearch';

interface SongsRepertoireViewProps {
  songs: Song[];
  organizationId: string;
  /** Líder e administrador podem editar e excluir. */
  canManage: boolean;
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
  onOpenNewSong,
  onEditSong,
  onSaveSong,
  onDeleteSong,
  readOnly = false,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');
  const [selectedKey, setSelectedKey] = useState<string>('ALL');
  
  // Mobile active subtab: 'list' | 'preview'
  const [mobileView, setMobileView] = useState<'list' | 'preview'>('list');

  // Música com os detalhes abertos
  const [selectedId, setSelectedId] = useState<string | null>(songs[0]?.id ?? null);
  // Lê sempre da lista, para a ficha refletir o que acabou de ser salvo.
  const selectedSong = songs.find((s) => s.id === selectedId) ?? songs[0] ?? null;

  // Extract all unique tags
  const allTags = Array.from(new Set(songs.flatMap(s => s.tags)));

  // Filter songs
  const filteredSongs = songs.filter(song => {
    if (selectedTag !== 'ALL' && !song.tags.includes(selectedTag)) return false;
    if (selectedKey !== 'ALL' && canonicalKey(song.defaultKey) !== selectedKey) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        song.title.toLowerCase().includes(q) ||
        song.artist.toLowerCase().includes(q) ||
        song.tags.some(t => t.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const handleSelectSong = (song: Song) => {
    setSelectedId(song.id);
    setMobileView('preview');
  };

  const handleDelete = async (song: Song) => {
    if (await onDeleteSong(song.id)) setMobileView('list');
  };

  const links = selectedSong
    ? [
        { label: 'YouTube', url: safeHttpUrl(selectedSong.youtubeUrl) },
        { label: 'Spotify', url: safeHttpUrl(selectedSong.spotifyUrl) },
      ]
    : [];

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="md:hidden">
          <h2 className="text-lg font-extrabold text-slate-900 tracking-tight">Repertório</h2>
          <p className="text-slate-500 text-xs mt-0.5">{songs.length} músicas</p>
        </div>

        {!readOnly && (
        <button
          onClick={onOpenNewSong}
          className="flex items-center justify-center space-x-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-sm shadow-indigo-200 transition w-full sm:w-auto sm:ml-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Nova música</span>
        </button>
        )}
      </div>

      {!readOnly && (
        <MusicDiscoverySearch
          songs={songs}
          organizationId={organizationId}
          onAddSong={onSaveSong}
        />
      )}

      {/* Mobile Switcher (lista ou detalhes) */}
      <div className="lg:hidden flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs">
        <button
          onClick={() => setMobileView('list')}
          className={`flex-1 py-2 text-center font-bold rounded-lg transition ${
            mobileView === 'list'
              ? 'bg-white text-indigo-700 shadow-xs'
              : 'text-slate-600'
          }`}
        >
          📋 Lista ({filteredSongs.length})
        </button>
        <button
          onClick={() => setMobileView('preview')}
          className={`flex-1 py-2 text-center font-bold rounded-lg transition ${
            mobileView === 'preview'
              ? 'bg-white text-indigo-700 shadow-xs'
              : 'text-slate-600'
          }`}
        >
          🎵 {selectedSong ? `Música (${selectedSong.title.split(' ')[0]})` : 'Detalhes'}
        </button>
      </div>

      {/* Search & Filters */}
      <div className={`${mobileView === 'list' ? 'block' : 'hidden lg:block'} bg-white p-3 rounded-xl border border-slate-200 shadow-xs space-y-2.5`}>
        <div className="flex flex-col sm:flex-row gap-2.5">
          
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              placeholder="Buscar música por título, cantor, tag..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2">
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

      {/* Main Split Grid: catálogo à esquerda, detalhes à direita */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        
        {/* Songs List */}
        <div className={`${mobileView === 'list' ? 'block' : 'hidden lg:block'} lg:col-span-5 space-y-2.5`}>
          {filteredSongs.map(song => {
            const isSelected = selectedSong?.id === song.id;
            return (
              <div
                key={song.id}
                onClick={() => handleSelectSong(song)}
                className={`p-3.5 rounded-2xl border transition cursor-pointer relative touch-manipulation active:scale-[0.99] ${
                  isSelected
                    ? 'bg-indigo-50/70 border-indigo-500 shadow-sm'
                    : 'bg-white border-slate-200/90 hover:border-slate-300 shadow-xs'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-slate-900 group-hover:text-indigo-600">
                      {song.title}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">{song.artist}</p>
                  </div>

                  <span className="shrink-0 bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-black px-2 py-1 rounded-lg">
                    {formatKey(song.defaultKey)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-2.5 pt-2 border-t border-slate-100">
                  {song.bpm && <span>BPM: <strong className="text-slate-700">{song.bpm}</strong></span>}
                  {song.timeSignature && <span>Compasso: <strong className="text-slate-700">{song.timeSignature}</strong></span>}
                  
                  {song.youtubeUrl && (
                    <span className="text-rose-700 font-bold">▶ Vídeo</span>
                  )}
                  <CifraClubButton song={song} className="ml-auto" />
                </div>

                {song.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {song.tags.map(tag => (
                      <span
                        key={tag}
                        className="bg-slate-100 text-slate-600 text-[10px] font-semibold px-2 py-0.5 rounded-md"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {filteredSongs.length === 0 && (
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
              <div className="border-b border-slate-100 pb-3.5">
                <h3 className="text-lg font-bold text-slate-900 break-words">{selectedSong.title}</h3>
                <p className="text-xs text-slate-500 font-medium break-words">{selectedSong.artist}</p>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div className="col-span-2 sm:col-span-1">
                  <dt className="font-semibold text-slate-500">Tom original</dt>
                  <dd className="mt-0.5 font-bold text-indigo-700">{formatKey(selectedSong.defaultKey)}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">BPM</dt>
                  <dd className="mt-0.5 text-slate-800">{selectedSong.bpm ?? 'Não informado'}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Compasso</dt>
                  <dd className="mt-0.5 text-slate-800">{selectedSong.timeSignature || 'Não informado'}</dd>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <dt className="font-semibold text-slate-500">Tags</dt>
                  <dd className="mt-0.5 text-slate-800">{selectedSong.tags.join(', ') || 'Nenhuma'}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="font-semibold text-slate-500">Observações de arranjo</dt>
                  <dd className="mt-0.5 whitespace-pre-wrap break-words leading-relaxed text-slate-800">
                    {selectedSong.technicalNotes || 'Nenhuma'}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="font-semibold text-slate-500">Cifra Club</dt>
                  <dd className="mt-1 space-y-1">
                    <CifraClubButton song={selectedSong} className="px-3 py-1.5 text-xs" />
                    <p className="break-all text-[11px] text-slate-500">
                      {safeCifraClubUrl(selectedSong.cifraClubUrl) ?? 'Sem link cadastrado: o botão pesquisa a música.'}
                    </p>
                  </dd>
                </div>
                {links.map((link) => (
                  <div key={link.label} className="col-span-2">
                    <dt className="font-semibold text-slate-500">{link.label}</dt>
                    <dd className="mt-0.5">
                      {link.url ? (
                        <a href={link.url} target="_blank" rel="noreferrer" className="break-all text-indigo-700 underline">
                          {link.url}
                        </a>
                      ) : (
                        <span className="text-slate-800">Não informado</span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>

              {canManage && (
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5">
                  <button
                    onClick={() => onEditSong(selectedSong)}
                    className="flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition touch-manipulation"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Editar
                  </button>
                  <button
                    onClick={() => handleDelete(selectedSong)}
                    className="ml-auto flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 transition touch-manipulation"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Excluir
                  </button>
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
