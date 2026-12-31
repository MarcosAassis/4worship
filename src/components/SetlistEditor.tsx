import React, { useContext, useState } from 'react';
import { AudioLines, Check, ChevronDown, GripVertical, Guitar, ListX, Pencil, Plus, Trash2, Youtube } from 'lucide-react';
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
const iconLink = 'flex h-7 w-9 items-center justify-center rounded-md';
const iconButton = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-lg';
const pill = 'min-h-11 rounded-full border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800 focus:border-indigo-500 focus:outline-none';
const action = 'flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold transition sm:flex-none';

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
  // Música com as instruções e os links abertos, na alteração.
  const [open, setOpen] = useState<string | null>(null);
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
  // Arrastar pela alça, com o dedo ou o mouse: o alvo é a música que está debaixo do ponteiro.
  const drag = (e: React.PointerEvent) => {
    if (!dragging) return;
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-item]');
    if (under) setOver(under.dataset.item!);
    // Perto da borda, a janela rola junto.
    const box = (e.currentTarget as HTMLElement).closest<HTMLElement>('.overflow-y-auto');
    if (!box) return;
    const { top, bottom } = box.getBoundingClientRect();
    if (e.clientY < top + 60) box.scrollBy(0, -12);
    else if (e.clientY > bottom - 60) box.scrollBy(0, 12);
  };
  const drop = () => {
    if (dragging && over) move(list.findIndex((s) => s.id === dragging), list.findIndex((s) => s.id === over));
    endDrag();
  };

  const members: ScheduleMember[] = event.members;
  // Qualquer pessoa da escala pode cantar; quem está como vocal ou ministro vem primeiro.
  const sings = (m: ScheduleMember) => /vocal|ministro/i.test(m.instrument);
  const singers = members.filter((m) => !m.user.removedAt).sort((a, b) => Number(sings(b)) - Number(sings(a)));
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
          {edit && (
            <button
              type="button"
              onClick={() => window.confirm('Tirar todas as músicas desta escala?') && save([])}
              className={`${action} border border-rose-200 bg-rose-50 text-rose-700`}
            >
              <ListX className="h-4 w-4" /> Limpar
            </button>
          )}
          {playlist && !edit && (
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

      <ol className="space-y-1.5">
        {list.map((item, index) => {
          const { title, artist } = item.song;
          const youtube = safeHttpUrl(item.song.youtubeUrl);
          const spotify = safeHttpUrl(item.song.spotifyUrl);
          // Sem link salvo, o Cifra Club abre a pesquisa pela música.
          const cifra = safeCifraClubUrl(item.song.cifraClubUrl) ? 'Cifra Club' : 'Buscar no Cifra Club';
          const relative = relativeKey(item.assignedKey);
          const vocal = dance ? undefined : singerName(item.leadSingerId);
          const links = (
            <div className="mt-0.5 flex gap-1.5">
                    <a
                      href={cifraClubLink(item.song, item.assignedKey)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${cifra}: ${title}`}
                      title={cifra}
                      className={`${iconLink} bg-amber-50 text-amber-800`}
                    >
                      <Guitar className="h-3.5 w-3.5" />
                    </a>
                    {youtube && (
                      <a
                        href={youtube}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`YouTube: ${title}`}
                        title="YouTube"
                        className={`${iconLink} bg-rose-50 text-rose-700`}
                      >
                        <Youtube className="h-3.5 w-3.5" />
                      </a>
                    )}
                    {spotify && (
                      <a
                        href={spotify}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Spotify: ${title}`}
                        title="Spotify"
                        className={`${iconLink} bg-emerald-50 text-emerald-700`}
                      >
                        <AudioLines className="h-3.5 w-3.5" />
                      </a>
                    )}
            </div>
          );
          if (edit) {
            const expanded = open === item.id;
            return (
              <li
                key={item.id}
                data-item={item.id}
                className={`rounded-2xl border bg-white ${
                  over === item.id && dragging !== item.id ? 'border-indigo-500' : 'border-slate-200'
                } ${dragging === item.id ? 'opacity-50' : ''}`}
              >
                <div className="flex items-center gap-1 py-1.5 pl-1 pr-2">
                  <button
                    type="button"
                    aria-label={`Mudar a ordem de ${title}: arraste ou use as setas do teclado`}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragging(item.id);
                    }}
                    onPointerMove={drag}
                    onPointerUp={drop}
                    onPointerCancel={endDrag}
                    onKeyDown={(e) => {
                      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                      e.preventDefault();
                      move(index, index + (e.key === 'ArrowUp' ? -1 : 1));
                    }}
                    className={`${iconButton} cursor-grab touch-none select-none text-indigo-600`}
                  >
                    <GripVertical className="h-5 w-5" />
                  </button>
                  <span className="w-7 shrink-0 text-base font-extrabold text-indigo-700">{index + 1}ª</span>
                  <div className="min-w-0 flex-1">
                    <h5 className="line-clamp-2 break-words text-sm font-bold leading-snug text-slate-900">{title}</h5>
                    <p className="truncate text-[11px] text-slate-500">{artist}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => save(list.filter((s) => s.id !== item.id))}
                    aria-label={`Remover ${title}`}
                    className={`${iconButton} text-rose-600`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex items-center gap-2 border-t border-slate-200 px-2 py-1.5">
                  <select
                    aria-label={`Tom de ${title}`}
                    value={item.assignedKey}
                    onChange={(e) => patch(item.id, { assignedKey: e.target.value })}
                    className={`${pill} w-20 shrink-0 text-indigo-700`}
                  >
                    <KeyOptions current={item.assignedKey} />
                  </select>
                  {!dance && (
                    <select
                      aria-label={`Quem canta ${title}`}
                      value={item.leadSingerId ?? ''}
                      onChange={(e) => patch(item.id, { leadSingerId: e.target.value || undefined })}
                      className={`${pill} min-w-0 flex-1`}
                    >
                      <option value="">Quem canta?</option>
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
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-label={`Instruções e links de ${title}`}
                    onClick={() => setOpen(expanded ? null : item.id)}
                    className={`${iconButton} ml-auto ${item.customNotes ? 'text-indigo-600' : 'text-slate-500'}`}
                  >
                    <ChevronDown className={`h-5 w-5 transition ${expanded ? 'rotate-180' : ''}`} />
                  </button>
                </div>
                {expanded && (
                  <div className="space-y-2 border-t border-slate-200 p-2">
                    <input
                      type="text"
                      aria-label={`Instruções para ${title}`}
                      maxLength={500}
                      value={item.customNotes ?? ''}
                      onChange={(e) => patch(item.id, { customNotes: e.target.value || undefined })}
                      placeholder={dance ? 'Instruções para a dança...' : 'Instruções para a banda...'}
                      className={`${field} min-h-11 placeholder-slate-400`}
                    />
                    {links}
                  </div>
                )}
              </li>
            );
          }
          return (
            <li key={item.id} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5">
              <div className="flex items-center gap-2 sm:gap-3">
                <span className="w-4 shrink-0 self-center text-center text-xs font-extrabold text-indigo-700">
                  {index + 1}
                </span>
                <SongCover song={item.song} className="h-10 w-10" />
                <div className="min-w-0 flex-1">
                  <h5 className="line-clamp-2 break-words text-[13px] font-bold leading-snug text-slate-900">{title}</h5>
                  <p className="truncate text-[11px] text-slate-500">{artist}</p>
                  {vocal && <p className="break-words text-xs text-slate-600">Canta: {vocal}</p>}
                  {item.customNotes && (
                    <p className="break-words text-xs italic text-slate-500">{item.customNotes}</p>
                  )}
                  {links}
                </div>
                <div
                  title={`Tom: ${formatKey(item.assignedKey)}`}
                  className="flex min-w-10 shrink-0 flex-col items-center rounded-lg bg-indigo-50 px-1.5 py-1 text-indigo-700"
                >
                  <span className="text-sm font-extrabold leading-tight">{item.assignedKey}</span>
                  {relative && <span className="text-[9px] leading-tight">rel. {relative}</span>}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
