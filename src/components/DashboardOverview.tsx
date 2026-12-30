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
  AlertTriangle,
  MapPin,
  Pencil,
  CalendarOff,
  Sparkles,
  BellRing,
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
  onOpenNewEvent: () => void;
  onOpenNewSong: () => void;
  /** Só chega quando há rascunho futuro para preencher. */
  onSuggest?: () => void;
  onOpenSettings?: () => void;
  onSelectEvent: (event: WorshipEvent) => void;
  onNavigateToTab: (tab: AppTab) => void;
  onUpdateMusician: (user: User) => void | Promise<boolean>;
  /** Na nuvem: substituições e período de restrições. */
  extra?: React.ReactNode;
  unavailability?: { withReason?: boolean; isLocked?: (date: string) => boolean };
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
  onOpenNewEvent,
  onOpenNewSong,
  onSuggest,
  onOpenSettings,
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
  const attentionEvents = events
    .filter(
      (e) =>
        e.status !== 'COMPLETED' &&
        e.date >= today &&
        (e.status === 'DRAFT' || personStatuses(e.members).some((status) => status !== 'CONFIRMED')),
    )
    .sort(byDate);

  const awaitingMe = events
    .filter((e) => {
      const mine = e.members.filter((m) => m.userId === currentUser.id);
      return e.status === 'PUBLISHED' && e.date >= today && mine.length > 0 && personStatus(mine) === 'PENDING';
    })
    .sort(byDate);

  /** O que falta na escala, sempre em palavras. */
  const situation = (evt: WorshipEvent) => {
    if (evt.status === 'DRAFT') return { text: 'Falta publicar', tone: 'text-amber-700' };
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

  const attention = (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <AlertTriangle className="h-4 w-4 text-amber-500" /> Precisa de atenção
      </h3>
      {attentionEvents.length === 0 ? (
        <p className="mt-1 text-sm text-slate-500">Tudo em dia na equipe.</p>
      ) : (
        <div className="mt-3 space-y-2">
          {attentionEvents.slice(0, 5).map((evt) => {
            const note = situation(evt);
            return (
              <button
                key={evt.id}
                type="button"
                onClick={() => onSelectEvent(evt)}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-slate-100 px-3 py-2 text-left transition hover:border-amber-200 hover:bg-amber-50/40"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-bold text-slate-800">{evt.title}</span>
                  <span className={`block text-[11px] ${note.tone}`}>
                    {formatDay(evt.date)} {formatMonth(evt.date)} · {note.text}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            );
          })}
        </div>
      )}
    </section>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-4 md:space-y-6">
      <div className="relative overflow-hidden rounded-3xl bg-[#0c1222] px-4 py-5 text-white shadow-sm sm:px-8 sm:py-6">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 right-24 h-56 w-56 rounded-full bg-violet-500/10 blur-3xl" />

        <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex max-w-xl items-start gap-4">
            <MinistryLogo
              org={activeOrg}
              size="lg"
              className="ring-1 ring-white/15 shadow-lg shadow-black/25"
            />
            <div className="min-w-0 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-300/90">
                {greeting}, {firstName}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{activeOrg.name}</h2>
                {canManage && onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[11px] font-bold text-white/80 transition hover:bg-white/10"
                  >
                    <Pencil className="h-3 w-3" />
                    Editar
                  </button>
                )}
              </div>
              {activeOrg.churchName?.trim() && (
                <p className="text-sm leading-relaxed text-white/60">{activeOrg.churchName}</p>
              )}
            </div>
          </div>

          {canManage && (
            <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
              <button
                type="button"
                onClick={onOpenNewEvent}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-indigo-900/40 transition hover:bg-indigo-400"
              >
                <Plus className="h-4 w-4" />
                Nova escala
              </button>
              {onSuggest && (
                <button
                  type="button"
                  onClick={onSuggest}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-indigo-300/40 bg-indigo-500/20 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-500/30"
                >
                  <Sparkles className="h-4 w-4 text-amber-300" />
                  Gerar equipe automaticamente
                </button>
              )}
              {repertoire && (
                <button
                  type="button"
                  onClick={onOpenNewSong}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/10"
                >
                  <Music2 className="h-4 w-4 text-amber-300" />
                  Nova música
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {awaitingMe.length > 0 && (
        <section aria-label="Falta você confirmar" className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900">
            <BellRing className="h-4 w-4 text-indigo-600" /> Falta você confirmar
          </h3>
          <div className="space-y-2">
            {awaitingMe.map((evt) => (
              <button
                key={evt.id}
                type="button"
                onClick={() => onSelectEvent(evt)}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition hover:border-indigo-300"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-slate-900">{evt.title}</span>
                  <span className="block text-xs text-slate-500">
                    {formatDay(evt.date)} {formatMonth(evt.date)} · {evt.time}
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center text-xs font-bold text-indigo-700">
                  Responder <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {extra}

      {canManage && attention}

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
                  {rehearsalLabel(evt) && (
                    <p className="mt-0.5 break-words text-xs font-semibold text-indigo-700">Ensaio: {rehearsalLabel(evt)}</p>
                  )}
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

      {!canManage && attention}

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

      <div className={`grid grid-cols-2 gap-3 ${repertoire ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
        <button
          onClick={() => onNavigateToTab('schedules')}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-xs transition hover:border-indigo-200 hover:shadow-sm"
        >
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-600">
            <Calendar className="h-3.5 w-3.5" /> Escalas
          </p>
          <p className="mt-2 text-2xl font-black tracking-tight">{events.length}</p>
          <p className="mt-0.5 text-xs text-slate-500">cultos no calendário</p>
        </button>

        <button
          onClick={() => onNavigateToTab('schedules')}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-xs transition hover:border-emerald-200 hover:shadow-sm"
        >
          <p className="flex items-center justify-between text-[11px] font-semibold text-emerald-600">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5" /> Confirmações
            </span>
            <span>{confirmationRate}%</span>
          </p>
          <p className="mt-2 text-2xl font-black tracking-tight">{confirmedPositions}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {pendingPositions} pendentes · {declinedPositions} recusas
          </p>
          <div className="mt-3 flex h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="bg-emerald-500" style={{ width: `${confirmationRate}%` }} />
            <div
              className="bg-amber-400"
              style={{ width: `${totalPositions ? (pendingPositions / totalPositions) * 100 : 0}%` }}
            />
            <div
              className="bg-rose-400"
              style={{ width: `${totalPositions ? (declinedPositions / totalPositions) * 100 : 0}%` }}
            />
          </div>
        </button>

        {repertoire && (
        <button
          onClick={() => onNavigateToTab('songs')}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-xs transition hover:border-violet-200 hover:shadow-sm"
        >
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-violet-600">
            <Music2 className="h-3.5 w-3.5" /> Repertório
          </p>
          <p className="mt-2 text-2xl font-black tracking-tight">{songs.length}</p>
          <p className="mt-0.5 text-xs text-slate-500">músicas cadastradas</p>
        </button>
        )}

        <button
          onClick={() => onNavigateToTab('musicians')}
          className={`rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-xs transition hover:border-sky-200 hover:shadow-sm ${repertoire ? '' : 'col-span-2 lg:col-span-1'}`}
        >
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-600">
            <Users className="h-3.5 w-3.5" /> Equipe
          </p>
          <p className="mt-2 text-2xl font-black tracking-tight">{musicians.length}</p>
          <p className="mt-0.5 text-xs text-slate-500">membros ativos</p>
        </button>
      </div>
    </div>
  );
};
