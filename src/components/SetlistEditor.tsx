import React, { useContext, useState } from 'react';
import { ArrowDown, ArrowUp, AudioLines, Check, GripVertical, Guitar, Pencil, Plus, Trash2, Youtube } from 'lucide-react';
import { ScheduleMember, SetlistSong, Song, WorshipEvent } from '../types';
import { newId } from '../services/ids';
import { formatKey, relativeKey } from '../services/musicKeys';
import { cifraClubLink, safeCifraClubUrl, safeHttpUrl } from '../services/cifraClub';
import { moveItem, youtubePlaylist } from '../services/songMedia';
import { KeyOptions } from './KeyOptions';
import { Sheet } from './Sheet';
import { SongCover } from './SongCover';
import { SongPicker } from './SongPicker';
import { MinistryKind } from './functionOptions';

interface SetlistEditorProps {
  event: WorshipEvent;
  allSongs: Song[];
  readOnly: boolean;
  onChange: (setlist: SetlistSong[]) => void;
}

const field =
  'w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none';
const iconLink = 'flex h-9 w-9 items-center justify-center rounded-lg border';
const iconButton = 'flex h-10 w-10 items-center justify-center rounded-lg';
const action = 'flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold transition sm:flex-none';

/** Ordem das músicas do culto: a liderança edita; o músico consulta. */
export const SetlistEditor: React.FC<SetlistEditorProps> = ({ event, allSongs, readOnly, onChange }) => {
  // O projeto não tem os tipos do React, então as props chegam sem tipo.
  const list: SetlistSong[] = event.setlist;
  // Na dança a música é da apresentação: não há vocal nem banda.
  const dance = useContext(MinistryKind) === 'dance';
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const edit = editing && !readOnly && list.length > 0;
  const playlist = youtubePlaylist(list.map((item) => item.song.youtubeUrl));

  const save = (next: SetlistSong[]) => onChange(next.map((item, i) => ({ ...item, order: i + 1 })));
  const move = (from: number, to: number) => {
    const next = moveItem(list, from, to);
    if (next !== list) save(next);
  };
  const patch = (id: string, changes: Partial<SetlistSong>) =>
    onChange(list.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  const endDrag = () => {
    setDragging(null);
    setOver(null);
  };

  const members: ScheduleMember[] = event.members;
  const singers = members.filter((m) => m.instrument.toLowerCase().includes('vocal') && !m.user.removedAt);
  const singerName = (id?: string) => members.find((m) => m.userId === id)?.user.name;

  return (
    <div className="space-y-3">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <h4 className="min-w-0 text-xs font-bold uppercase tracking-wider text-slate-600">
          Músicas em ordem ({list.length})
        </h4>
        {!readOnly && list.length > 0 && (
          <button
            type="button"
            aria-pressed={edit}
            onClick={() => setEditing(!edit)}
            className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
              edit ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            {edit ? <Check className="h-4 w-4" /> : <Pencil className="h-4 w-4" />}
            {edit ? 'Concluir' : 'Alterar'}
          </button>
        )}
      </div>

      {(!readOnly || playlist) && (
        <div className="flex flex-wrap gap-2">
          {!readOnly && (
            <button type="button" onClick={() => setAdding(true)} className={`${action} bg-indigo-600 text-white hover:bg-indigo-700`}>
              <Plus className="h-4 w-4" /> Adicionar músicas
            </button>
          )}
          {playlist && (
            <a
              href={playlist.url}
              target="_blank"
              rel="noopener noreferrer"
              className={`${action} border border-rose-200 bg-rose-50 text-rose-700`}
            >
              <Youtube className="h-4 w-4" /> Ouvir no YouTube ({playlist.count})
            </a>
          )}
        </div>
      )}

      {adding && !readOnly && (
        <Sheet full label="Adicionar músicas" title="Adicionar músicas" onClose={() => setAdding(false)}>
          <SongPicker
            songs={allSongs}
            inSetlist={new Set(list.map((item) => item.songId))}
            onAdd={(chosen) => {
              save([
                ...list,
                ...chosen.map(({ song, key }) => ({
                  id: newId('set'),
                  songId: song.id,
                  song,
                  assignedKey: key,
                  order: 0,
                })),
              ]);
              setAdding(false);
            }}
          />
        </Sheet>
      )}

      {!list.length && (
        <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs italic text-slate-500">
          Nenhuma música adicionada ao repertório {dance ? 'desta apresentação' : 'deste culto'} ainda.
        </p>
      )}

      <ol className="space-y-2">
        {list.map((item, index) => {
          const { title, artist } = item.song;
          const youtube = safeHttpUrl(item.song.youtubeUrl);
          const spotify = safeHttpUrl(item.song.spotifyUrl);
          // Sem link salvo, o Cifra Club abre a pesquisa pela música.
          const cifra = safeCifraClubUrl(item.song.cifraClubUrl) ? 'Cifra Club' : 'Buscar no Cifra Club';
          const relative = relativeKey(item.assignedKey);
          const vocal = dance ? undefined : singerName(item.leadSingerId);
          return (
            <li
              key={item.id}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault();
                setOver(item.id);
              }}
              onDrop={(e) => {
                e.preventDefault();
                move(list.findIndex((s) => s.id === dragging), index);
                endDrag();
              }}
              className={`space-y-2 rounded-xl border bg-white p-3 shadow-xs ${
                over === item.id && dragging !== item.id ? 'border-indigo-500' : 'border-slate-200'
              } ${dragging === item.id ? 'opacity-50' : ''}`}
            >
              <div className="flex items-start gap-2 sm:gap-3">
                {edit && (
                  // Arrastar é só para mouse; no celular e no teclado, as setas.
                  <span
                    draggable
                    aria-hidden
                    title="Arraste para mudar a ordem"
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', item.id);
                      e.dataTransfer.effectAllowed = 'move';
                      const row = e.currentTarget.closest('li');
                      if (row) e.dataTransfer.setDragImage(row, 20, 20);
                      setDragging(item.id);
                    }}
                    onDragEnd={endDrag}
                    className="hidden cursor-grab self-center text-slate-400 sm:block"
                  >
                    <GripVertical className="h-4 w-4" />
                  </span>
                )}
                <span className="w-4 shrink-0 self-center text-center text-xs font-extrabold text-indigo-700">
                  {index + 1}
                </span>
                <SongCover song={item.song} className="h-12 w-12" />
                <div className="min-w-0 flex-1">
                  <h5 className="line-clamp-2 break-words text-sm font-bold leading-snug text-slate-900">{title}</h5>
                  <p className="truncate text-xs text-slate-500">{artist}</p>
                  {!edit && vocal && <p className="break-words text-xs text-slate-600">Vocal: {vocal}</p>}
                  {!edit && item.customNotes && (
                    <p className="break-words text-xs italic text-slate-500">{item.customNotes}</p>
                  )}
                  <div className="mt-1.5 flex gap-2">
                    <a
                      href={cifraClubLink(item.song)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${cifra}: ${title}`}
                      title={cifra}
                      className={`${iconLink} border-amber-200 bg-amber-50 text-amber-800`}
                    >
                      <Guitar className="h-4 w-4" />
                    </a>
                    {youtube && (
                      <a
                        href={youtube}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`YouTube: ${title}`}
                        title="YouTube"
                        className={`${iconLink} border-rose-200 bg-rose-50 text-rose-700`}
                      >
                        <Youtube className="h-4 w-4" />
                      </a>
                    )}
                    {spotify && (
                      <a
                        href={spotify}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Spotify: ${title}`}
                        title="Spotify"
                        className={`${iconLink} border-emerald-200 bg-emerald-50 text-emerald-700`}
                      >
                        <AudioLines className="h-4 w-4" />
                      </a>
                    )}
                  </div>
                </div>
                <div
                  title={`Tom: ${formatKey(item.assignedKey)}`}
                  className="flex min-w-12 shrink-0 flex-col items-center rounded-xl border border-indigo-200 bg-indigo-50 px-2 py-1 text-indigo-700"
                >
                  <span className="text-[10px] font-bold uppercase">Tom</span>
                  <span className="text-lg font-extrabold leading-tight">{item.assignedKey}</span>
                  {relative && <span className="text-[10px]">rel. {relative}</span>}
                </div>
              </div>

              {edit && (
                <div className="space-y-2 border-t border-slate-200 pt-2">
                  <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2 sm:grid-cols-[6rem_12rem_minmax(0,1fr)]">
                    <select
                      aria-label={`Tom de ${title}`}
                      value={item.assignedKey}
                      onChange={(e) => patch(item.id, { assignedKey: e.target.value })}
                      className={`${field} font-bold text-indigo-700`}
                    >
                      <KeyOptions current={item.assignedKey} prefix="Tom: " />
                    </select>
                    {!dance && (
                      <select
                        aria-label={`Vocal de ${title}`}
                        value={item.leadSingerId ?? ''}
                        onChange={(e) => patch(item.id, { leadSingerId: e.target.value || undefined })}
                        className={field}
                      >
                        <option value="">(Líder de Louvor)</option>
                        {item.leadSingerId && !singers.some((m) => m.userId === item.leadSingerId) && (
                          <option value={item.leadSingerId}>{singerName(item.leadSingerId) ?? 'Fora da escala'}</option>
                        )}
                        {[...new Map(singers.map((m) => [m.userId, m])).values()].map((m) => (
                          <option key={m.userId} value={m.userId}>
                            {m.user.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="text"
                      aria-label={`Instruções para ${title}`}
                      maxLength={500}
                      value={item.customNotes ?? ''}
                      onChange={(e) => patch(item.id, { customNotes: e.target.value || undefined })}
                      placeholder={dance ? 'Instruções para a dança...' : 'Instruções para a banda...'}
                      className={`${field} col-span-2 placeholder-slate-400 ${dance ? 'sm:col-span-2' : 'sm:col-span-1'}`}
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => move(index, index - 1)}
                      disabled={index === 0}
                      aria-label={`Subir ${title}`}
                      className={`${iconButton} border border-slate-200 text-slate-600 disabled:opacity-30`}
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(index, index + 1)}
                      disabled={index === list.length - 1}
                      aria-label={`Descer ${title}`}
                      className={`${iconButton} border border-slate-200 text-slate-600 disabled:opacity-30`}
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => save(list.filter((s) => s.id !== item.id))}
                      aria-label={`Remover ${title}`}
                      className={`${iconButton} ml-auto border border-rose-200 text-rose-600`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
};
