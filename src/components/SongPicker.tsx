import React, { useState } from 'react';
import { Check, Plus, Search } from 'lucide-react';
import { Song } from '../types';
import { formatKey } from '../services/musicKeys';
import { searchText } from '../services/songMedia';
import { KeyOptions } from './KeyOptions';
import { SongCover } from './SongCover';

interface SongPickerProps {
  songs: Song[];
  /** Músicas que já estão no culto. */
  inSetlist: Set<string>;
  onAdd: (chosen: { song: Song; key: string }[]) => void;
}

/** Busca por nome, escolhe várias e já define o tom de cada uma. */
export const SongPicker: React.FC<SongPickerProps> = ({ songs, inSetlist, onAdd }) => {
  const [query, setQuery] = useState('');
  // A ordem das escolhas é a ordem em que entram no culto.
  const [chosen, setChosen] = useState<{ id: string; key: string }[]>([]);

  const wanted = searchText(query);
  const visible = songs.filter((song) => searchText(`${song.title} ${song.artist}`).includes(wanted));
  const picked = chosen.flatMap(({ id, key }) => {
    const song = songs.find((s) => s.id === id);
    return song ? [{ song, key }] : [];
  });

  const toggle = (song: Song) =>
    setChosen((list) =>
      list.some((c) => c.id === song.id)
        ? list.filter((c) => c.id !== song.id)
        : [...list, { id: song.id, key: song.defaultKey }],
    );

  const confirm = () => {
    onAdd(picked);
    setChosen([]);
    setQuery('');
  };

  return (
    <section aria-label="Adicionar músicas" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
      <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-800">
        <Plus className="h-4 w-4 text-indigo-600" />
        Adicionar músicas
      </h4>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          type="search"
          aria-label="Buscar música pelo nome"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por música ou artista..."
          className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        />
      </div>

      <ul className="max-h-64 space-y-1 overflow-y-auto">
        {visible.map((song) => {
          const choice = chosen.find((c) => c.id === song.id);
          return (
            <li
              key={song.id}
              className={`flex items-center gap-2 rounded-lg border p-2 ${
                choice ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white'
              }`}
            >
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(choice)}
                  onChange={() => toggle(song)}
                  className="h-4 w-4 shrink-0 accent-indigo-600"
                />
                <SongCover song={song} className="h-9 w-9" />
                <span className="min-w-0">
                  <span className="block truncate text-xs font-bold text-slate-900">{song.title}</span>
                  <span className="block truncate text-[11px] text-slate-500">
                    {song.artist}
                    {inSetlist.has(song.id) && ' · já está nesta escala'}
                  </span>
                </span>
              </label>
              {choice ? (
                <select
                  aria-label={`Tom de ${song.title} nesta escala`}
                  value={choice.key}
                  onChange={(e) =>
                    setChosen((list) => list.map((c) => (c.id === song.id ? { ...c, key: e.target.value } : c)))
                  }
                  className="w-20 shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold text-indigo-700"
                >
                  <KeyOptions current={choice.key} />
                </select>
              ) : (
                <span className="shrink-0 px-2 text-[11px] font-bold text-slate-500" title={formatKey(song.defaultKey)}>
                  {song.defaultKey}
                </span>
              )}
            </li>
          );
        })}
        {!visible.length && (
          <li className="p-3 text-center text-xs text-slate-500">
            {songs.length ? 'Nenhuma música com esse nome.' : 'O repertório ainda está vazio.'}
          </li>
        )}
      </ul>

      <button
        type="button"
        onClick={confirm}
        disabled={!picked.length}
        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-700 disabled:opacity-50"
      >
        <Check className="h-4 w-4" />
        {picked.length > 1 ? `Adicionar ${picked.length} músicas` : picked.length ? 'Adicionar 1 música' : 'Marque as músicas'}
      </button>
    </section>
  );
};
