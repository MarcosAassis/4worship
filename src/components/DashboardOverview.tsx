import React from 'react';
import { MinistryLogo } from './MinistryLogo';
import {
  Calendar,
  Users,
  Music2,
  CheckCircle2,
  Clock,
  Plus,
  ChevronRight,
  MapPin,
  CalendarOff,
  Sparkles,
  BellRing,
  Repeat,
} from 'lucide-react';
import { WorshipEvent, Song, User, Organization, AppTab } from '../types';
import { UnavailabilityEditor } from './UnavailabilityEditor';
import { todayIso } from '../services/songUpdates';
import { hasRepertoire, ministryType } from '../services/ministry';
import { rehearsalLabel } from '../services/rehearsal';
import { personStatus, personStatuses } from '../services/roster';

interface DashboardOverviewProps {
  events: WorshipEvent[];
  songs: Song[];
  musicians: User[];
  activeOrg: Organization;
  currentUserName: string;
  currentUser: User;
  canManage: boolean;
  /** Músico com permissão de cadastrar músicas. */
  canAddSong?: boolean;
  onOpenNewEvent: () => void;
  onOpenNewSong: () => void;
  /** Só chega quando há rascunho futuro para preencher. */
  onSuggest?: () => void;
  onOpenSettings?: () => void;
  onSelectEvent: (event: WorshipEvent) => void;
  onNavigateToTab: (tab: AppTab) => void;
  onUpdateMusician: (user: User) => void | Promise<boolean>;
  /** Na nuvem: substituições. */
  extra?: React.ReactNode;
  unavailability?: { withReason?: boolean };
  /** Data de hoje no fuso da igreja. */
  today?: string;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  events,
  songs,
  musicians,
  activeOrg,
  currentUserName,
  currentUser,
  canManage,
  canAddSong,
  onOpenNewEvent,
  onOpenNewSong,
  onSuggest,
  onSelectEvent,
  onNavigateToTab,
  onUpdateMusician,
  extra,
  unavailability,
  today = todayIso(),
}) => {
  const repertoire = hasRepertoire(ministryType(activeOrg.type));
  let totalPositions = 0;
  let confirmedPositions = 0;
  let pendingPositions = 0;
  let declinedPositions = 0;

  events.forEach((evt) => {
    personStatuses(evt.members).forEach((status) => {
      totalPositions++;
      if (status === 'CONFIRMED') confirmedPositions++;
      else if (status === 'PENDING') pendingPositions++;
      else declinedPositions++;
    });
  });

  const confirmationRate =
    totalPositions > 0 ? Math.round((confirmedPositions / totalPositions) * 100) : 0;

  const upcoming = events
    .filter((e) => e.status !== 'COMPLETED' && e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 4);

  const byDate = (a: WorshipEvent, b: WorshipEvent) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time);

  // Rascunho futuro também pede ação: a equipe só fica sabendo depois de publicar.
  const awaitingMe = events
    .filter((e) => {
      const mine = e.members.filter((m) => m.userId === currentUser.id);
      return e.status === 'PUBLISHED' && e.date >= today && mine.length > 0 && personStatus(mine) === 'PENDING';
    })
    .sort(byDate);

  /** O que falta na escala, sempre em palavras. */
  const situation = (evt: WorshipEvent) => {
    if (evt.status === 'DRAFT') {
      return { text: canManage ? 'Falta publicar' : 'Rascunho: você é o ministro do dia', tone: 'text-amber-700' };
    }
    const statuses = personStatuses(evt.members);
    if (!statuses.length) return { text: 'Sem equipe', tone: 'text-slate-500' };
    const pending = statuses.filter((s) => s === 'PENDING').length;
    const declined = statuses.filter((s) => s === 'DECLINED').length;
    const parts = [
      pending > 0 && `${pending} aguardando`,
      declined > 0 && `${declined} ${declined === 1 ? 'recusou' : 'recusaram'}`,
    ].filter(Boolean);
    if (!parts.length) return { text: 'Todos confirmados', tone: 'text-emerald-700' };
    return { text: parts.join(' · '), tone: declined ? 'text-rose-700' : 'text-amber-700' };
  };

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
  const firstName = currentUserName.replace(' (Você)', '').split(' ')[0];

  const formatDay = (dateStr: string) => dateStr.split('-')[2];
  const formatMonth = (dateStr: string) => {
    const [, m] = dateStr.split('-');
    const date = new Date(2000, parseInt(m) - 1, 1);
    return date.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  };

  const teamPending = canManage
    ? events
        .filter((e) => e.status === 'PUBLISHED' && e.date >= today && personStatuses(e.members).includes('PENDING'))
        .sort(byDate)
    : [];
  const waiting = awaitingMe.length ? awaitingMe : teamPending;
  const scales = waiting.length === 1 ? '1 escala' : `${waiting.length} escalas`;

  // O ensaio mais perto, de qualquer escala publicada que ainda não passou.
  const rehearsal = events
    .filter((e) => e.status === 'PUBLISHED' && e.rehearsalDate && e.rehearsalDate >= today)
    .sort((a, b) =>
      `${a.rehearsalDate} ${a.rehearsalTime ?? ''}`.localeCompare(`${b.rehearsalDate} ${b.rehearsalTime ?? ''}`),
    )[0];

  const stats = [
    { tab: 'schedules' as const, icon: Calendar, value: events.length, label: events.length === 1 ? 'escala' : 'escalas', tone: 'text-indigo-600' },
    ...(repertoire
      ? [{ tab: 'songs' as const, icon: Music2, value: songs.length, label: songs.length === 1 ? 'música' : 'músicas', tone: 'text-violet-600' }]
      : []),
    { tab: 'musicians' as const, icon: Users, value: musicians.length, label: musicians.length === 1 ? 'pessoa' : 'pessoas', tone: 'text-sky-600' },
    { tab: 'schedules' as const, icon: CheckCircle2, value: `${confirmationRate}%`, label: 'confirmado', tone: 'text-emerald-600' },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-4 md:space-y-6">
      <p className="text-sm font-bold text-slate-900">
        {greeting}, {firstName}
      </p>

      <section aria-label="Ministério" className="rounded-2xl border border-slate-200/80 bg-white p-2 shadow-xs">
        <div className={`grid ${stats.length === 4 ? 'grid-cols-4' : 'grid-cols-3'}`}>
          {stats.map(({ tab, icon: Icon, value, label, tone }) => (
            <button
              key={label}
              type="button"
              onClick={() => onNavigateToTab(tab)}
              className="flex min-h-11 min-w-0 flex-col items-center rounded-xl py-1.5 transition hover:bg-slate-50"
            >
              <span className="flex items-center gap-1 text-base font-black text-slate-900">
                <Icon className={`h-4 w-4 ${tone}`} />
                {value}
              </span>
              <span className="max-w-full truncate text-[11px] text-slate-500">{label}</span>
            </button>
          ))}
        </div>
      </section>

      {!canManage && canAddSong && repertoire && (
        <button
          type="button"
          onClick={onOpenNewSong}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700"
        >
          <Music2 className="h-4 w-4 text-indigo-600" /> Nova música
        </button>
      )}

      {canManage && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpenNewEvent}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 sm:flex-none"
          >
            <Plus className="h-4 w-4" /> Nova escala
          </button>
          {repertoire && (
            <button
              type="button"
              onClick={onOpenNewSong}
              aria-label="Nova música"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Music2 className="h-4 w-4 text-indigo-600" /> Música
            </button>
          )}
          {onSuggest && (
            <button
              type="button"
              onClick={onSuggest}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 text-sm font-bold text-indigo-700 sm:w-auto"
            >
              <Sparkles className="h-4 w-4" /> Gerar equipe automaticamente
            </button>
          )}
        </div>
      )}

      {waiting.length > 0 && (
        <button
          type="button"
          onClick={() => onSelectEvent(waiting[0])}
          className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-left text-xs font-bold text-amber-800"
        >
          <BellRing className="h-4 w-4 shrink-0" />
          <span className="flex-1">
            {awaitingMe.length ? `Falta você confirmar ${scales}` : `Falta confirmação em ${scales}`}
          </span>
          <ChevronRight className="h-4 w-4 shrink-0" />
        </button>
      )}

      {rehearsal && (
        <button
          type="button"
          onClick={() => onSelectEvent(rehearsal)}
          className="flex min-h-11 w-full items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-left shadow-xs transition hover:border-indigo-200"
        >
          <Repeat className="h-4 w-4 shrink-0 text-indigo-600" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-slate-900">Próximo ensaio</span>
            <span className="block break-words text-xs font-semibold text-indigo-700">{rehearsalLabel(rehearsal)}</span>
            <span className="block truncate text-[11px] text-slate-500">{rehearsal.title}</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
        </button>
      )}

      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Próximas escalas</h3>
          <button
            onClick={() => onNavigateToTab('schedules')}
            className="inline-flex items-center text-xs font-semibold text-indigo-600 hover:text-indigo-800"
          >
            Ver todas <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="space-y-2.5">
          {upcoming.length === 0 && (
            <p className="py-8 text-center text-sm text-slate-400">Nenhum culto agendado.</p>
          )}
          {upcoming.map((evt) => {
            const note = situation(evt);
            return (
              <button
                key={evt.id}
                onClick={() => onSelectEvent(evt)}
                className="flex w-full items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-3 text-left transition hover:border-indigo-200 hover:bg-white"
              >
                <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-indigo-50 text-indigo-800">
                  <span className="text-[9px] font-bold uppercase">
                    {formatMonth(evt.date)}
                  </span>
                  <span className="text-lg font-black leading-none">{formatDay(evt.date)}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-900">{evt.title}</p>
                  <p className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                    <Clock className="h-3 w-3" />
                    {evt.time}
                    <MapPin className="h-3 w-3" />
                    <span className="truncate">{evt.location}</span>
                  </p>
                  <p className={`mt-0.5 text-xs font-semibold ${note.tone}`}>{note.text}</p>
                </div>
                <div className="shrink-0 text-right">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      evt.status !== 'DRAFT'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {evt.status === 'PUBLISHED' ? 'Publicada' : evt.status === 'COMPLETED' ? 'Concluída' : 'Rascunho'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {extra}

      <section className="rounded-2xl border border-amber-200/80 bg-white p-5 shadow-xs">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <CalendarOff className="h-4 w-4 text-amber-600" />
              Minha indisponibilidade
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Bloqueie datas em que você não pode servir. A escala avisa o líder na hora de montar a equipe.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateToTab('musicians')}
            className="inline-flex shrink-0 items-center text-xs font-semibold text-indigo-600 hover:text-indigo-800"
          >
            Ver equipe <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
        <UnavailabilityEditor user={currentUser} onUpdate={onUpdateMusician} {...unavailability} />
      </section>
    </div>
  );
};
