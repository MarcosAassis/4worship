import React, { useState } from 'react';
import { CalendarOff, Mail, MessageCircle, MoreHorizontal, Plus, Search, Trash2 } from 'lucide-react';
import { User, UserRole, ROLE_LABELS, InstrumentType, WorshipEvent, Organization } from '../types';
import { INSTRUMENTS } from '../services/autoSchedule';
import { groupDates } from '../services/roster';
import { initials, searchText } from '../services/songMedia';
import { FunctionsButton, FunctionsDialog } from './FunctionsDialog';
import { InviteCodeCard } from './InviteCodeCard';
import { Sheet } from './Sheet';
import { localIsoDate, rangeLabel, UnavailabilityEditor } from './UnavailabilityEditor';

interface MusiciansViewProps {
  musicians: User[];
  events: WorshipEvent[];
  activeOrg: Organization;
  canManage: boolean;
  currentUserId: string;
  onOpenNewMusician: () => void;
  onDeleteMusician: (id: string) => void;
  onUpdateMusician: (user: User) => void | Promise<boolean>;
  onRegenerateInvite: () => void;
  /** Na nuvem, o líder não altera outros líderes nem administradores. */
  canEditMember?: (member: User) => boolean;
  /** Só para administradores, na nuvem. */
  onChangeRole?: (member: User, role: UserRole) => void;
  /** Na nuvem: motivo nas datas bloqueadas e trava do período fechado. */
  unavailability?: { withReason?: boolean; isLocked?: (date: string) => boolean };
  /** Data de hoje no fuso do ministério. */
  today?: string;
}

/** Períodos mostrados no cartão; os demais ficam na janela. */
const SHOWN_RANGES = 3;

const ROLE_STYLES: Record<UserRole, string> = {
  ADMIN: 'bg-purple-50 text-purple-700 border-purple-200',
  TEAM_LEADER: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  MUSICIAN: 'bg-slate-100 text-slate-700 border-slate-200',
};

const action =
  'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 sm:min-h-9';

export const MusiciansView: React.FC<MusiciansViewProps> = ({
  musicians,
  events,
  activeOrg,
  canManage,
  currentUserId,
  onOpenNewMusician,
  onDeleteMusician,
  onUpdateMusician,
  onRegenerateInvite,
  canEditMember,
  onChangeRole,
  unavailability,
  today = localIsoDate(),
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [instrumentFilter, setInstrumentFilter] = useState<string>('ALL');
  const [open, setOpen] = useState<{ id: string; panel: 'functions' | 'dates' | 'options' } | null>(null);

  const query = searchText(searchQuery.trim());
  const filteredMusicians = musicians.filter((m) => {
    if (instrumentFilter === 'UNASSIGNED' && m.instruments.length > 0) return false;
    if (instrumentFilter !== 'ALL' && instrumentFilter !== 'UNASSIGNED' && !m.instruments.includes(instrumentFilter as InstrumentType)) {
      return false;
    }
    return !query || [m.name, m.email, m.phone ?? '', ...m.instruments].some((text) => searchText(text).includes(query));
  });

  const canEditFunctions = (m: User) => canManage && (canEditMember?.(m) ?? true);
  const canEditDates = (m: User) => canManage || m.id === currentUserId;
  const canRemove = (m: User) => canEditFunctions(m) && (!canEditMember || m.id !== currentUserId);
  const canSetRole = (m: User) => Boolean(onChangeRole && m.hasAccount);

  const target = open && musicians.find((m) => m.id === open.id);

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900 md:hidden">Equipe</h2>
          <p aria-live="polite" className="text-xs text-slate-500">
            {filteredMusicians.length === musicians.length
              ? `${musicians.length} ${musicians.length === 1 ? 'voluntário' : 'voluntários'}`
              : `${filteredMusicians.length} de ${musicians.length} voluntários`}
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={onOpenNewMusician}
            className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 sm:min-h-9"
          >
            <Plus className="h-4 w-4" />
            <span>Novo voluntário</span>
          </button>
        )}
      </div>

      {canManage && <InviteCodeCard org={activeOrg} canRegenerate onRegenerate={onRegenerateInvite} />}

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            aria-label="Buscar pessoa"
            placeholder="Buscar pelo nome..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 sm:min-h-10"
          />
        </div>
        <select
          aria-label="Filtrar por função"
          value={instrumentFilter}
          onChange={(e) => setInstrumentFilter(e.target.value)}
          className="min-h-11 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none sm:min-h-10"
        >
          <option value="ALL">Todas as funções</option>
          <option value="UNASSIGNED">Sem função definida</option>
          {INSTRUMENTS.map((inst) => (
            <option key={inst} value={inst}>{inst}</option>
          ))}
        </select>
      </div>

      {!filteredMusicians.length && (
        <p className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
          {musicians.length ? 'Ninguém com esse nome ou função.' : 'A equipe ainda está vazia.'}
        </p>
      )}

      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {filteredMusicians.map((musician) => {
          const scales = events.filter((e) => e.members.some((m) => m.userId === musician.id)).length;
          // Só chega para a liderança e a própria pessoa.
          const noShows = events.filter((e) => e.members.some((m) => m.userId === musician.id && m.noShowAt && m.status !== 'DECLINED')).length;
          const phone = musician.phone?.replace(/\D/g, '');
          const ranges = groupDates(
            (musician.blockedDates ?? []).filter((d) => d >= today),
            // O banco já não entrega o motivo aos colegas; a tela também não mostra.
            canEditDates(musician) ? musician.blockedReasons : undefined,
          );

          return (
            <li
              key={musician.id}
              data-testid="team-member"
              className="flex min-w-0 flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs"
            >
              <div className="flex items-start gap-2.5">
                <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white">
                  {initials(musician.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="break-words text-sm font-bold text-slate-900">{musician.name}</h3>
                  <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-slate-500">
                    <span className={`rounded-md border px-1.5 py-0.5 font-bold ${ROLE_STYLES[musician.role]}`}>
                      {ROLE_LABELS[musician.role]}
                    </span>
                    <span>
                      {scales} {scales === 1 ? 'escala' : 'escalas'} · desde{' '}
                      {new Date(musician.createdAt).toLocaleDateString('pt-BR')}
                    </span>
                  </p>
                  {noShows > 0 && (
                    <p className="text-[11px] font-bold text-rose-700">
                      {noShows} {noShows === 1 ? 'falta sem aviso' : 'faltas sem aviso'}
                    </p>
                  )}
                </div>
                {(canSetRole(musician) || canRemove(musician)) && (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`Opções de ${musician.name}`}
                    onClick={() => setOpen({ id: musician.id, panel: 'options' })}
                    className="-mr-1 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                )}
              </div>

              {canEditFunctions(musician) ? (
                <FunctionsButton
                  name={musician.name}
                  instruments={musician.instruments}
                  onClick={() => setOpen({ id: musician.id, panel: 'functions' })}
                />
              ) : musician.instruments.length ? (
                <div className="flex flex-wrap gap-1 text-xs">
                  {musician.instruments.map((inst) => (
                    <span key={inst} className="rounded-md bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700">
                      {inst}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs font-semibold text-amber-800">Função ainda não definida pelo líder.</p>
              )}

              {ranges.length > 0 && (
                <div className="text-[11px]">
                  <p className="mb-1 font-bold text-slate-500">Não pode em</p>
                  <ul className="flex flex-wrap gap-1">
                    {ranges.slice(0, SHOWN_RANGES).map((range) => (
                      <li key={range.start} className="max-w-full break-words rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-900">
                        {rangeLabel(range.start, range.end)}
                        {range.reason && <span className="font-normal"> · {range.reason}</span>}
                      </li>
                    ))}
                    {ranges.length > SHOWN_RANGES && (
                      <li className="px-1 py-0.5 font-semibold text-slate-500">e mais {ranges.length - SHOWN_RANGES}</li>
                    )}
                  </ul>
                </div>
              )}

              <div className="mt-auto space-y-2 border-t border-slate-100 pt-2.5">
                <p className="truncate text-[11px] text-slate-500">
                  {[musician.email, musician.phone].filter(Boolean).join(' · ') || 'Sem contato cadastrado'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {phone && (
                    <a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${musician.name}`} className={action}>
                      <MessageCircle className="h-3.5 w-3.5 text-emerald-600" /> WhatsApp
                    </a>
                  )}
                  {musician.email && (
                    <a href={`mailto:${musician.email}`} aria-label={`E-mail para ${musician.name}`} className={action}>
                      <Mail className="h-3.5 w-3.5 text-indigo-600" /> E-mail
                    </a>
                  )}
                  {canEditDates(musician) && (
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      aria-label={`Indisponibilidade de ${musician.name}`}
                      onClick={() => setOpen({ id: musician.id, panel: 'dates' })}
                      className={`${action} flex-1`}
                    >
                      <CalendarOff className="h-3.5 w-3.5 text-amber-600" /> Indisponibilidade
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {target && open.panel === 'functions' && canEditFunctions(target) && (
        <FunctionsDialog
          key={target.id}
          name={target.name}
          own={target.instruments}
          initial={target.instruments}
          version={target.instruments.join('|')}
          hint="O que a pessoa sabe fazer. A função de cada culto é escolhida na escala."
          emptyLabel="Salvar sem função"
          onConfirm={(instruments) => {
            void onUpdateMusician({ ...target, instruments });
            setOpen(null);
          }}
          onCancel={() => setOpen(null)}
        />
      )}

      {target && open.panel === 'dates' && canEditDates(target) && (
        <Sheet
          label={`Indisponibilidade de ${target.name}`}
          title={`Indisponibilidade de ${target.name}`}
          onClose={() => setOpen(null)}
        >
          <div className="safe-area-pb min-h-0 overflow-y-auto p-4">
            <div className="pb-2">
              <UnavailabilityEditor user={target} onUpdate={onUpdateMusician} today={today} {...unavailability} />
            </div>
          </div>
        </Sheet>
      )}

      {target && open.panel === 'options' && (canSetRole(target) || canRemove(target)) && (
        <Sheet label={`Opções de ${target.name}`} title={target.name} onClose={() => setOpen(null)}>
          <div className="safe-area-pb min-h-0 space-y-3 overflow-y-auto p-4">
            {canSetRole(target) && (
              <label className="block text-xs font-bold text-slate-700">
                Papel no app
                <select
                  value={target.role}
                  onChange={(e) => {
                    // Fecha antes: o aviso do resultado não fica atrás da janela.
                    setOpen(null);
                    onChangeRole!(target, e.target.value as UserRole);
                  }}
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800"
                >
                  {Object.entries(ROLE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
            )}
            {canRemove(target) && (
              <button
                type="button"
                onClick={() => {
                  setOpen(null);
                  onDeleteMusician(target.id);
                }}
                className="mb-2 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700"
              >
                <Trash2 className="h-4 w-4" /> Remover da equipe
              </button>
            )}
          </div>
        </Sheet>
      )}
    </div>
  );
};
