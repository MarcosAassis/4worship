// Grade do panorama: uma coluna por escala, uma linha por função.
import React, { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import type { InstrumentType, User, WorshipEvent } from '../types';
import { gridColumns, gridRows, leadsBy, nextColumn } from '../services/panorama';
import { Avatar } from './Avatar';

const ICONS: Partial<Record<InstrumentType, string>> = {
  Ministro: '🎙️',
  'Vocal Líder': '🎤',
  'Backing Vocal': '🎤',
  Violão: '🎸',
  Guitarra: '🎸',
  Baixo: '🎸',
  Bateria: '🥁',
  Percussão: '🪘',
  'Teclado / Piano': '🎹',
  Saxofone: '🎷',
  Violino: '🎻',
  Flauta: '🪈',
  Trompete: '🎺',
  'Mesa de Som (Áudio)': '🎛️',
  'Transmissão / Live': '📡',
  'Projeção / Mídia': '🖥️',
  Iluminação: '💡',
  Fotografia: '📷',
  Vídeo: '🎥',
};

const ANSWERS = {
  CONFIRMED: { label: 'Confirmado', dot: 'bg-emerald-500' },
  PENDING: { label: 'Aguardando resposta', dot: 'bg-amber-400' },
  DECLINED: { label: 'Recusou', dot: 'bg-rose-500' },
} as const;

const part = (iso: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', options).replace('.', '');

export const ScheduleGrid: React.FC<{
  events: WorshipEvent[];
  team: User[];
  today: string;
  onOpenEvent: (event: WorshipEvent, team?: boolean) => void;
  onNewEvent: () => void;
}> = ({ events, team, today, onOpenEvent, onNewEvent }) => {
  const [person, setPerson] = useState('');
  const columns = gridColumns(events, today, person);
  const rows = gridRows(columns);
  const next = nextColumn(columns, today);
  const users = new Map<string, User>(team.map((u) => [u.id, u]));
  const scroller = useRef<HTMLDivElement>(null);

  // Abre já na próxima escala; as passadas ficam para a esquerda.
  useEffect(() => {
    const box = scroller.current;
    const head = box?.querySelector<HTMLElement>('[data-next]');
    const corner = box?.querySelector<HTMLElement>('[data-corner]');
    if (box && head && corner) box.scrollLeft = head.offsetLeft - corner.offsetWidth;
  }, [next, person]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <select
          aria-label="Filtrar por pessoa"
          value={person}
          onChange={(e) => setPerson(e.target.value)}
          className="min-h-11 max-w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700"
        >
          <option value="">Todas as pessoas</option>
          {[...team].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map((u) => (
            <option key={u.id} value={u.id}>{u.name}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={onNewEvent}
          className="flex min-h-11 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white"
        >
          <Plus className="h-4 w-4" /> Escala
        </button>
      </div>

      {!columns.length || !rows.length ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs font-semibold text-slate-600">
          Nenhuma escala com equipe para mostrar.
        </p>
      ) : (
        <div ref={scroller} className="relative max-h-[70vh] overflow-auto rounded-2xl border border-slate-200 bg-white">
          <table className="border-separate border-spacing-0 text-left">
            <thead>
              <tr>
                <th data-corner scope="col" className="sticky left-0 top-0 z-20 w-20 min-w-20 border-b border-r border-slate-200 bg-slate-50">
                  <span className="sr-only">Função</span>
                </th>
                {columns.map((event, i) => (
                  <th
                    key={event.id}
                    scope="col"
                    data-next={i === next ? '' : undefined}
                    className={`sticky top-0 z-10 border-b border-r border-slate-200 p-0 ${
                      i === next ? 'bg-indigo-50' : 'bg-slate-50'
                    } ${event.date < today ? 'opacity-70' : ''}`}
                  >
                    <button type="button" onClick={() => onOpenEvent(event)} className="flex w-36 items-center gap-2 px-2 py-2 text-left">
                      <span className="text-2xl font-black text-slate-900">{event.date.slice(8)}</span>
                      <span className="min-w-0 text-[11px] font-semibold leading-tight text-slate-600">
                        <span className="block">{part(event.date, { weekday: 'short' })} · {part(event.date, { month: 'short' })}</span>
                        <span className="block truncate">{event.time.slice(0, 5)} {event.title}</span>
                        {event.status === 'DRAFT' && <span className="block font-bold text-amber-700">Rascunho</span>}
                      </span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((role) => (
                <tr key={role}>
                  <th scope="row" className="sticky left-0 z-10 w-20 min-w-20 border-b border-r border-slate-200 bg-slate-50 px-1 py-2 text-center">
                    <span aria-hidden className="block text-2xl">{ICONS[role] ?? '🎵'}</span>
                    <span className="block break-words text-[10px] font-bold leading-tight text-slate-700">{role}</span>
                  </th>
                  {columns.map((event) => {
                    const lines = event.members.filter((m) => m.instrument === role);
                    const leader = leadsBy(event, role) ? users.get(event.leaderId) : undefined;
                    return (
                      <td key={event.id} className="border-b border-r border-slate-200 p-1 align-middle">
                        {/* Largura fixa: nome comprido é cortado em vez de alargar a coluna. */}
                        <div className="w-36">
                        {lines.map((line) => (
                          <button
                            key={line.userId}
                            type="button"
                            onClick={() => onOpenEvent(event, true)}
                            className="flex min-h-10 w-full items-center gap-1.5 rounded-lg px-1 text-left hover:bg-slate-50"
                          >
                            <Avatar user={users.get(line.userId) ?? { name: '?', photoUrl: undefined }} className="h-7 w-7 rounded-full bg-indigo-600 text-[10px] text-white" />
                            <span className="min-w-0 flex-1 truncate text-xs font-bold text-slate-800">
                              {users.get(line.userId)?.name ?? 'Fora do grupo'}
                            </span>
                            <span role="img" aria-label={ANSWERS[line.status].label} title={ANSWERS[line.status].label} className={`h-2 w-2 shrink-0 rounded-full ${ANSWERS[line.status].dot}`} />
                          </button>
                        ))}
                        {!lines.length && leader && (
                          <p className="flex min-h-10 items-center gap-1.5 px-1">
                            <Avatar user={leader} className="h-7 w-7 rounded-full bg-indigo-600 text-[10px] text-white" />
                            <span className="truncate text-xs font-bold text-slate-800">{leader.name}</span>
                          </p>
                        )}
                        {!lines.length && !leader && (
                          <button
                            type="button"
                            onClick={() => onOpenEvent(event, true)}
                            aria-label={`Escalar ${role} em ${event.title}, ${event.date.slice(8)}/${event.date.slice(5, 7)}`}
                            className="flex min-h-10 w-full items-center justify-center rounded-lg text-slate-400 hover:bg-slate-50"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="flex flex-wrap gap-3 text-[11px] text-slate-500">
        {Object.values(ANSWERS).map((a) => (
          <span key={a.label} className="flex items-center gap-1">
            <span aria-hidden className={`h-2 w-2 rounded-full ${a.dot}`} /> {a.label}
          </span>
        ))}
      </p>
    </div>
  );
};
