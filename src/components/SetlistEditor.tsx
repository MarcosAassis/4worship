import React, { useContext, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Trash2, Youtube } from 'lucide-react';
import { ScheduleMember, SetlistSong, Song, WorshipEvent } from '../types';
import { newId } from '../services/ids';
import { formatKey } from '../services/musicKeys';
import { safeHttpUrl } from '../services/cifraClub';
import { moveItem } from '../services/songMedia';
import { CifraClubButton } from './CifraClubButton';
import { KeyOptions } from './KeyOptions';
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

/** Ordem das músicas do culto: a liderança edita; o músico consulta. */
export const SetlistEditor: React.FC<SetlistEditorProps> = ({ event, allSongs, readOnly, onChange }) => {
  // O projeto não tem os tipos do React, então as props chegam sem tipo.
  const list: SetlistSong[] = event.setlist;
  // Na dança a música é da apresentação: não há vocal nem banda.
  const dance = useContext(MinistryKind) === 'dance';
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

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
    <div className="space-y-4">
      {!readOnly && (
        <SongPicker
          songs={allSongs}
          inSetlist={new Set(list.map((item) => item.songId))}
          onAdd={(chosen) =>
            save([
              ...list,
              ...chosen.map(({ song, key }) => ({
                id: newId('set'),
                songId: song.id,
                song,
                assignedKey: key,
                order: 0,
              })),
            ])
          }
        />
      )}

      <div className="space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
          Músicas em Ordem de Execução ({list.length})
        </h4>

        {!list.length && (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs italic text-slate-500">
            Nenhuma música adicionada ao repertório {dance ? 'desta apresentação' : 'deste culto'} ainda.
          </p>
        )}

        <ol className="space-y-2">
          {list.map((item, index) => {
            const youtube = safeHttpUrl(item.song.youtubeUrl);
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
                <div className="flex items-center gap-2">
                  {!readOnly && (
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
                      className="hidden cursor-grab text-slate-400 sm:block"
                    >
                      <GripVertical className="h-4 w-4" />
                    </span>
                  )}
                  <span className="w-4 shrink-0 text-center text-xs font-extrabold text-indigo-700">{index + 1}</span>
                  <SongCover song={item.song} className="h-10 w-10" />
                  <div className="min-w-0 flex-1">
                    <h5 className="truncate text-xs font-bold text-slate-900">{item.song.title}</h5>
                    <p className="truncate text-[11px] text-slate-500">{item.song.artist}</p>
                  </div>
                  {!readOnly && (
                    <div className="flex shrink-0 items-center">
                      <button
                        type="button"
                        onClick={() => move(index, index - 1)}
                        disabled={index === 0}
                        aria-label={`Subir ${item.song.title}`}
                        className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => move(index, index + 1)}
                        disabled={index === list.length - 1}
                        aria-label={`Descer ${item.song.title}`}
                        className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => save(list.filter((s) => s.id !== item.id))}
                        aria-label={`Remover ${item.song.title}`}
                        className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>

                {readOnly ? (
                  <div className="space-y-1 text-xs">
                    <p className="font-bold text-indigo-700">Tom: {formatKey(item.assignedKey)}</p>
                    {!dance && singerName(item.leadSingerId) && (
                      <p className="text-slate-600">Vocal: {singerName(item.leadSingerId)}</p>
                    )}
                    {item.customNotes && <p className="break-words italic text-slate-500">{item.customNotes}</p>}
                  </div>
                ) : (
                  <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2 sm:grid-cols-[6rem_12rem_minmax(0,1fr)]">
                    <select
                      aria-label={`Tom de ${item.song.title}`}
                      title={formatKey(item.assignedKey)}
                      value={item.assignedKey}
                      onChange={(e) => patch(item.id, { assignedKey: e.target.value })}
                      className={`${field} font-bold text-indigo-700`}
                    >
                      <KeyOptions current={item.assignedKey} prefix="Tom: " />
                    </select>
                    {!dance && (
                    <select
                      aria-label={`Vocal de ${item.song.title}`}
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
                      aria-label={`Instruções para ${item.song.title}`}
                      maxLength={500}
                      value={item.customNotes ?? ''}
                      onChange={(e) => patch(item.id, { customNotes: e.target.value || undefined })}
                      placeholder={dance ? 'Instruções para a dança...' : 'Instruções para a banda...'}
                      className={`${field} col-span-2 placeholder-slate-400 ${dance ? 'sm:col-span-2' : 'sm:col-span-1'}`}
                    />
                    <p className="col-span-full text-[11px] text-slate-500">Tom: {formatKey(item.assignedKey)}</p>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <CifraClubButton song={item.song} />
                  {youtube && (
                    <a
                      href={youtube}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 font-semibold text-rose-700 hover:underline"
                    >
                      <Youtube className="h-3.5 w-3.5" /> YouTube
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
};
