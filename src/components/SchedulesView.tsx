import { Avatar } from './Avatar';
import React, { useContext, useState } from 'react';
import {
  Calendar,
  Clock,
  Plus,
  Check,
  X,
  Rows3,
  Share2,
  Trash2,
  Sparkles,
  Search,
  Copy,
} from 'lucide-react';
import { WorshipEvent } from '../types';
import { todayIso } from '../services/songUpdates';
import { relativeDay, searchText } from '../services/songMedia';
import { scaleShareText } from '../services/shareText';
import { MinistryKind } from './functionOptions';
import { byPerson, personStatus, teamProgress } from '../services/roster';
import { TeamProgress } from './TeamProgress';

const COMPACT_KEY = '4worship_escalas_compacta';
const savedCompact = () => {
  try {
    return localStorage.getItem(COMPACT_KEY) === '1';
  } catch {
    return false;
  }
};

interface SchedulesViewProps {
  events: WorshipEvent[];
  onSelectEvent: (event: WorshipEvent) => void;
  onOpenNewEvent: () => void;
  onDeleteEvent: (eventId: string) => void;
  /** Músico na nuvem: só consulta. */
  readOnly?: boolean;
  /** Na nuvem: antes desta data não há o que publicar. */
  today?: string;
  /** Liderança: sugerir equipe para vários rascunhos de uma vez. */
  onSuggest?: () => void;
  onDuplicate?: (event: WorshipEvent) => void;
}

export const SchedulesView: React.FC<SchedulesViewProps> = ({
  events,
  onSelectEvent,
  onOpenNewEvent,
  onDeleteEvent,
  readOnly = false,
  today,
  onSuggest,
  onDuplicate,
}) => {
  const type = useContext(MinistryKind);
  const [tab, setTab] = useState<'next' | 'past'>('next');
  const [chosen, setFilter] = useState<'ALL' | 'PUBLISHED' | 'DRAFT'>('ALL');
  // Deixou de liderar com o filtro de rascunhos aberto: volta a mostrar tudo.
  const filter = readOnly && chosen === 'DRAFT' ? 'ALL' : chosen;
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [compact, setCompact] = useState(savedCompact);
  const toggleCompact = () => {
    setCompact(!compact);
    try {
      localStorage.setItem(COMPACT_KEY, compact ? '0' : '1');
    } catch {
      // Sem armazenamento, a escolha vale só até fechar.
    }
  };

  const now = today ?? todayIso();
  const upcoming = events.filter((e) => e.date >= now);
  const past = events.filter((e) => e.date < now);
  const when = (e: WorshipEvent) => `${e.date} ${e.time}`;

  const filteredEvents = (tab === 'next' ? upcoming : past)
    .filter((evt) => {
      if (filter === 'PUBLISHED' && evt.status === 'DRAFT') return false;
      if (filter === 'DRAFT' && evt.status !== 'DRAFT') return false;
      const q = searchText(searchQuery);
      return (
        !q ||
        [evt.title, evt.location, evt.date, evt.leaderName, ...evt.members.flatMap((m) => [m.user.name, m.instrument])]
          .some((value) => searchText(value).includes(q))
      );
    })
    // Próximas: a mais perto primeiro. Anteriores: a mais recente primeiro.
    .sort((a, b) => (tab === 'next' ? when(a).localeCompare(when(b)) : when(b).localeCompare(when(a))));

  const handleShareWhatsApp = (evt: WorshipEvent) => {
    const text = scaleShareText(type, evt);
    
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedId(evt.id);
      setTimeout(() => setCopiedId(null), 2500);
    }

    // Direct WhatsApp share on mobile / web
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const url = isMobile 
      ? `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`
      : `https://web.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
  };

  // Helper to format date nicely
  const formatDateBadge = (dateStr: string) => {
    try {
      const [year, month, day] = dateStr.split('-');
      const date = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
      const weekDay = date.toLocaleDateString('pt-BR', { weekday: 'short' }).toUpperCase().replace('.', '');
      const monthName = date.toLocaleDateString('pt-BR', { month: 'short' }).toUpperCase().replace('.', '');
      return { weekDay, day, monthName };
    } catch {
      return { weekDay: 'CULTO', day: '00', monthName: 'DATA' };
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="md:hidden">
          <h2 className="text-lg font-extrabold text-slate-900 tracking-tight">Escalas</h2>
          <p className="text-slate-500 text-xs mt-0.5">{events.length} cultos no calendário</p>
        </div>
        {!readOnly && (
          <button
            onClick={onOpenNewEvent}
            className="ml-auto flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <Plus className="w-4 h-4" />
            <span>Nova escala</span>
          </button>
        )}
      </div>

      {!readOnly && onSuggest && (
        <button
          onClick={onSuggest}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-bold text-indigo-700 md:ml-auto md:w-auto"
        >
          <Sparkles className="h-4 w-4" /> Sugerir equipes
        </button>
      )}

      <div role="tablist" aria-label="Período" className="flex rounded-xl border border-slate-200 bg-slate-100 p-1">
        {([['next', 'Próximas', upcoming.length], ['past', 'Anteriores', past.length]] as const).map(
          ([id, label, count]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                tab === id ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              {label} ({count})
            </button>
          ),
        )}
      </div>

      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
          <input
            type="search"
            aria-label="Buscar escala"
            placeholder={type === 'music' ? 'Buscar por culto, músico, data...' : 'Buscar por culto, pessoa, data...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-white border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>
        <select
          aria-label="Filtrar por situação"
          value={filter}
          onChange={(e) => setFilter(e.target.value as typeof filter)}
          className="shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-semibold text-slate-800"
        >
          <option value="ALL">Todas</option>
          <option value="PUBLISHED">Publicadas</option>
          {!readOnly && <option value="DRAFT">Rascunhos</option>}
        </select>
        <button
          type="button"
          aria-pressed={compact}
          aria-label="Visualização compacta"
          title="Visualização compacta"
          onClick={toggleCompact}
          className={`flex min-w-10 shrink-0 items-center justify-center gap-1 rounded-lg border px-2 text-xs font-semibold ${
            compact ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'
          }`}
        >
          <Rows3 className="h-4 w-4" />
          <span className="hidden sm:inline">Compacta</span>
        </button>
      </div>

      {filteredEvents.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <Calendar className="mx-auto h-8 w-8 text-slate-400" />
          <h3 className="text-sm font-bold text-slate-800">
            {searchQuery || filter !== 'ALL'
              ? 'Nenhuma escala com esse filtro'
              : tab === 'next'
                ? 'Nenhuma escala marcada'
                : 'Nenhuma escala anterior'}
          </h3>
          {!readOnly && tab === 'next' && (
            <button
              onClick={onOpenNewEvent}
              className="inline-flex items-center space-x-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Criar Nova Escala</span>
            </button>
          )}
        </div>
      ) : (
        <ul className={`grid grid-cols-1 lg:grid-cols-2 ${compact ? 'gap-2' : 'gap-3'}`}>
          {filteredEvents.map((evt) => {
            const date = formatDateBadge(evt.date);
            const relative = relativeDay(evt.date, now);
            const situation = evt.status === 'PUBLISHED' ? 'Publicada' : evt.status === 'COMPLETED' ? 'Concluída' : 'Rascunho';
            const situationTone =
              evt.status === 'DRAFT'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200';
            const time = `${evt.time}${evt.endTime ? ` às ${evt.endTime}` : ''}`;

            if (compact) {
              return (
                <li key={evt.id}>
                  <button
                    type="button"
                    onClick={() => onSelectEvent(evt)}
                    className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left shadow-xs hover:border-indigo-300"
                  >
                    <span className="flex w-10 shrink-0 flex-col items-center text-indigo-700">
                      <span className="text-base font-black leading-none">{date.day}</span>
                      <span className="text-[10px] font-bold">{date.monthName}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-slate-900">{evt.title}</span>
                      <span className="block text-[11px] text-slate-500">
                        {date.weekDay} {time} · {teamProgress(evt.members).text}
                      </span>
                    </span>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold ${situationTone}`}>
                      {situation}
                    </span>
                  </button>
                </li>
              );
            }

            // Uma bolinha por pessoa.
            const team = byPerson(evt.members).map((lines) => ({
              user: lines[0].user,
              roles: lines.map((l) => l.instrument).join(', '),
              status: personStatus(lines),
            }));

            return (
              <li
                key={evt.id}
                className="relative flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-indigo-300"
              >
                <div className="flex items-start gap-3">
                  <div className="flex w-14 shrink-0 flex-col items-center rounded-xl border border-indigo-100 bg-indigo-50 py-1.5">
                    <span className="text-[10px] font-black tracking-wider text-indigo-700">{date.weekDay}</span>
                    <span className="text-xl font-black leading-none text-indigo-900">{date.day}</span>
                    <span className="text-[10px] font-bold text-indigo-700">{date.monthName}</span>
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="text-sm font-bold text-slate-900">
                      {/* O botão cobre o cartão inteiro; as ações ficam por cima. */}
                      <button
                        type="button"
                        onClick={() => onSelectEvent(evt)}
                        className="text-left break-words after:absolute after:inset-0 after:rounded-2xl"
                      >
                        {evt.title}
                      </button>
                    </h3>
                    <p className="flex items-center gap-1 text-xs text-slate-500">
                      <Clock className="h-3.5 w-3.5" />
                      {time}
                    </p>
                    <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">{relative}</span>
                      <span className={`rounded-full border px-2 py-0.5 ${situationTone}`}>{situation}</span>
                      {type === 'dance' && evt.purpose === 'presentation' && (
                        <span className="rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-purple-700">Apresentação</span>
                      )}
                    </p>
                  </div>
                </div>

                <TeamProgress members={evt.members} />

                {/* Só a foto enviada ao próprio app (photoUrl): endereço externo rastrearia quem abre a lista.
                    Acima do botão que cobre o cartão, para a dica de cada bolinha aparecer. */}
                {team.length > 0 && (
                  <ul
                    aria-label="Equipe"
                    onClick={() => onSelectEvent(evt)}
                    className="relative z-10 flex cursor-pointer -space-x-1.5"
                  >
                    {team.slice(0, 6).map(({ user, roles, status }) => {
                      const label = `${user.name}, ${roles}: ${
                        status === 'CONFIRMED' ? 'confirmado' : status === 'DECLINED' ? 'recusou' : 'pendente'
                      }`;
                      return (
                        <li
                          key={user.id}
                          title={label}
                          aria-label={label}
                          className={`relative rounded-full border-2 ${
                            status === 'CONFIRMED'
                              ? 'border-emerald-500'
                              : status === 'DECLINED'
                                ? 'border-rose-500'
                                : 'border-amber-400'
                          }`}
                        >
                          <Avatar user={user} className="h-7 w-7 rounded-full bg-indigo-600 text-[10px] text-white" />
                          {/* Ícone além da cor da borda. */}
                          <span
                            aria-hidden
                            className={`absolute -bottom-1 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full text-white ${
                              status === 'CONFIRMED' ? 'bg-emerald-600' : status === 'DECLINED' ? 'bg-rose-600' : 'bg-amber-600'
                            }`}
                          >
                            {status === 'CONFIRMED' ? (
                              <Check className="h-2.5 w-2.5" />
                            ) : status === 'DECLINED' ? (
                              <X className="h-2.5 w-2.5" />
                            ) : (
                              <Clock className="h-2.5 w-2.5" />
                            )}
                          </span>
                        </li>
                      );
                    })}
                    {team.length > 6 && (
                      <li className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-700">
                        +{team.length - 6}
                      </li>
                    )}
                  </ul>
                )}

                <div className="relative z-10 mt-auto flex items-center justify-end gap-1.5 border-t border-slate-100 pt-3">
                  <button
                    onClick={() => handleShareWhatsApp(evt)}
                    className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white"
                    title="Copiar e abrir mensagem formatada para o grupo do WhatsApp"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    {copiedId === evt.id ? 'Copiado!' : 'WhatsApp'}
                  </button>
                  {!readOnly && onDuplicate && (
                    <button
                      type="button"
                      onClick={() => onDuplicate(evt)}
                      className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Duplicar
                    </button>
                  )}
                  {!readOnly && (
                    <button
                      onClick={() => onDeleteEvent(evt.id)}
                      aria-label="Excluir escala"
                      title="Excluir escala"
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

    </div>
  );
};
