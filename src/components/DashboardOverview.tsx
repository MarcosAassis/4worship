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
import { byPerson, personStatus, personStatuses } from '../services/roster';
import { Avatar } from './Avatar';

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

  const countdown = (date: string) => {
    const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
    return days === 0 ? 'Hoje' : days === 1 ? 'Amanhã' : `Em ${days} dias`;
  };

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

  const mine = events
    .filter((e) => e.status === 'PUBLISHED' && e.date >= today && e.members.some((m) => m.userId === currentUser.id))
    .sort(byDate);
  const next = mine[0];
  const nextStatus = next && personStatus(next.members.filter((m) => m.userId === currentUser.id));
  // A próxima já está em destaque: não repete na lista de respostas pendentes.
  const otherPending = awaitingMe.filter((e) => e.id !== next?.id);

  const stats = [
    { tab: 'schedules' as const, icon: Calendar, value: events.length, label: events.length === 1 ? 'escala' : 'escalas', tone: 'text-indigo-600' },
    ...(repertoire
      ? [{ tab: 'songs' as const, icon: Music2, value: songs.length, label: songs.length === 1 ? 'música' : 'músicas', tone: 'text-violet-600' }]
      : []),
    { tab: 'musicians' as const, icon: Users, value: musicians.length, label: musicians.length === 1 ? 'pessoa' : 'pessoas', tone: 'text-sky-600' },
    { tab: 'schedules' as const, icon: CheckCircle2, value: `${confirmationRate}%`, label: 'confirmado', tone: 'text-emerald-600' },
  ];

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
      <p className="text-sm font-bold text-slate-900">
        {greeting}, {firstName}
      </p>

      <section aria-label="Ministério" className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs">
        <div className="flex items-center gap-3">
          <MinistryLogo org={activeOrg} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-extrabold tracking-tight text-slate-900">{activeOrg.name}</h2>
            {activeOrg.churchName?.trim() && <p className="truncate text-xs text-slate-500">{activeOrg.churchName}</p>}
          </div>
          {canManage && onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Editar ministério"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
            >
              <Pencil className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className={`mt-2 grid border-t border-slate-100 pt-1 ${stats.length === 4 ? 'grid-cols-4' : 'grid-cols-3'}`}>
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

      {next && (
        <section aria-label="Minha próxima escala">
          <h3 className="mb-2 text-sm font-bold text-slate-900">Minha próxima escala</h3>
          <button
            type="button"
            onClick={() => onSelectEvent(next)}
            className="w-full rounded-2xl border border-indigo-200 bg-white p-4 text-left shadow-xs transition hover:border-indigo-400"
          >
            <span className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                {formatDay(next.date)} {formatMonth(next.date)} · {next.time}
              </span>
              <span className="font-bold text-indigo-700">{countdown(next.date)}</span>
            </span>
            <span className="mt-1 block truncate text-base font-extrabold text-slate-900">{next.title}</span>
            <span className="mt-3 flex items-center justify-between gap-2">
              <span className="flex -space-x-2">
                {byPerson(next.members).slice(0, 5).map(([m]) => (
                  <Avatar
                    key={m.userId}
                    user={musicians.find((u) => u.id === m.userId) ?? m.user}
                    className="h-8 w-8 rounded-full border-2 border-white bg-indigo-100 text-[11px] font-bold text-indigo-700"
                  />
                ))}
              </span>
              <span
                className={`text-xs font-bold ${
                  nextStatus === 'CONFIRMED' ? 'text-emerald-700' : nextStatus === 'DECLINED' ? 'text-rose-700' : 'text-amber-700'
                }`}
              >
                {nextStatus === 'CONFIRMED' ? '✓ Confirmado' : nextStatus === 'DECLINED' ? '✕ Você recusou' : '⏳ Toque para confirmar'}
              </span>
            </span>
          </button>
        </section>
      )}

      {otherPending.length > 0 && (
        <section aria-label="Falta você confirmar" className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900">
            <BellRing className="h-4 w-4 text-indigo-600" /> Falta você confirmar
          </h3>
          <div className="space-y-2">
            {otherPending.map((evt) => (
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
    </div>
  );
};
