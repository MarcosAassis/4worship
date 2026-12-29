import React from 'react';
import { ExternalLink, Trash2 } from 'lucide-react';
import type { AttendanceStatus, InstrumentType, ScheduleMember, User, WorshipEvent } from '../types';
import { INSTRUMENTS } from '../services/autoSchedule';
import { initials } from '../services/songMedia';
import { formatDate, hasStarted } from '../services/dates';
import { changeFunction, functionChangeText, heldInstruments, unavailability } from '../services/roster';

interface RosterListProps {
  event: WorshipEvent;
  events: WorshipEvent[];
  users: User[];
  readOnly: boolean;
  currentUserId?: string;
  onChange: (members: ScheduleMember[]) => void;
  onPreviewInvite: (member: ScheduleMember) => void;
  memberExtras?: (member: ScheduleMember) => React.ReactNode;
  /** Linhas com pedido de substituição em aberto. */
  openRequests?: Set<string>;
  timeZone?: string;
  /** Na nuvem: a função de quem já tinha respondido mudou (manda o aviso). */
  onFunctionChanged?: (memberId: string) => void;
}

const STATUS_STYLE: Record<AttendanceStatus, string> = {
  CONFIRMED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  DECLINED: 'bg-rose-50 text-rose-800 border-rose-200',
};

/** Quem está na escala: trocar função, presença e retirar. */
export const RosterList: React.FC<RosterListProps> = ({
  event,
  events,
  users,
  readOnly,
  currentUserId,
  onChange,
  onPreviewInvite,
  memberExtras,
  openRequests,
  timeZone,
  onFunctionChanged,
}) => {
  // O projeto não tem os tipos do React, então as props chegam sem tipo.
  const members: ScheduleMember[] = event.members;
  const patch = (id: string, changes: Partial<ScheduleMember>) =>
    onChange(members.map((m) => (m.id === id ? { ...m, ...changes } : m)));

  const changeInstrument = (member: ScheduleMember, instrument: InstrumentType) => {
    const started = hasStarted(event, timeZone);
    const warnings = [
      !started && member.status !== 'PENDING' &&
        `${member.user.name} já respondeu. Ao mudar para ${instrument}, a presença volta para Pendente e será preciso confirmar de novo.`,
      openRequests?.has(member.id) && 'O pedido de substituição em aberto será cancelado.',
    ].filter(Boolean);
    if (warnings.length && !confirm(`${warnings.join(' ')} Continuar?`)) return;
    // A linha é a mesma: os links continuam valendo.
    const next = changeFunction(member, instrument, started);
    onChange(members.map((m) => (m.id === member.id ? next : m)));
    if (next.previousInstrument) onFunctionChanged?.(member.id);
  };

  const remove = (member: ScheduleMember) => {
    const lost = [
      member.status === 'CONFIRMED' && 'a presença confirmada',
      member.status === 'DECLINED' && 'o aviso de que não pode',
      member.noShowAt && 'a falta registrada',
      openRequests?.has(member.id) && 'o pedido de substituição',
    ].filter(Boolean);
    // Pode haver link enviado ou copiado: ele deixa de valer.
    const linked = Boolean(member.notifiedAt || member.linkedAt || event.status !== 'DRAFT');
    const lose =
      (lost.length ? ` Isso apaga ${lost.join(' e ')}.` : '') +
      (linked ? ' O link de confirmação desta pessoa deixa de valer.' : '');
    if (lose && !confirm(`Retirar ${member.user.name} (${member.instrument}) da escala?${lose}`)) return;
    onChange(members.filter((m) => m.id !== member.id));
  };

  return (
    <div className="space-y-2">
      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">Equipe Escalada ({members.length})</h4>

      {!members.length && (
        <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs italic text-slate-500">
          Ninguém escalado ainda.
        </p>
      )}

      <ul className="space-y-2">
        {members.map((member) => {
          const user = users.find((u) => u.id === member.userId);
          const blocked = user && unavailability(user, event, events);
          const phone = member.user.phone?.replace(/\D/g, '');
          const name = member.user.name;
          const held = heldInstruments(event, member.userId);
          return (
            <li key={member.id} data-testid="roster-line" className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-xs">
              <div className="flex items-start gap-2">
                <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-bold text-indigo-700">
                  {initials(name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-slate-900">{name}</p>
                  {member.user.email && <p className="truncate text-[11px] text-slate-500">{member.user.email}</p>}
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => remove(member)}
                    aria-label={`Retirar ${name} (${member.instrument})`}
                    title="Remover da escala"
                    className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:flex">
                {readOnly || member.user.removedAt ? (
                  <span className="self-center rounded-md border border-slate-200 bg-slate-100 px-2 py-1 font-semibold text-slate-800">
                    {member.instrument}
                  </span>
                ) : (
                  <select
                    aria-label={`Função de ${name}`}
                    value={member.instrument}
                    onChange={(e) => changeInstrument(member, e.target.value as InstrumentType)}
                    className="min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-bold text-indigo-700 sm:w-48"
                  >
                    {INSTRUMENTS.map((i) => (
                      <option key={i} value={i} disabled={i !== member.instrument && held.includes(i)}>
                        {i}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  aria-label={`Presença de ${name}`}
                  disabled={readOnly}
                  value={member.status}
                  onChange={(e) => {
                    const status = e.target.value as AttendanceStatus;
                    patch(member.id, {
                      status,
                      previousInstrument: undefined,
                      respondedAt: new Date().toISOString(),
                      // Quem avisou que não vai não tem falta.
                      noShowAt: status === 'DECLINED' ? undefined : member.noShowAt,
                    });
                  }}
                  className={`min-w-0 rounded-lg border px-2 py-1.5 font-bold focus:outline-none ${STATUS_STYLE[member.status]}`}
                >
                  <option value="CONFIRMED">✅ Confirmado</option>
                  <option value="PENDING">⏳ Pendente</option>
                  <option value="DECLINED">❌ Não Pode Ir</option>
                </select>
              </div>

              {member.status === 'DECLINED' && member.declineReason && (!readOnly || member.userId === currentUserId) && (
                <p className="break-words text-[11px] font-medium text-rose-700">Motivo: {member.declineReason}</p>
              )}
              {blocked && (
                <p className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                  ⚠️ Conflito de agenda
                  {!readOnly && `: ${blocked.text}${blocked.detail ? ` (${blocked.detail})` : ''}`}
                </p>
              )}
              {member.previousInstrument && member.status === 'PENDING' && (
                <div role="status" className="space-y-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                  <p className="font-semibold">{functionChangeText(member)}</p>
                  {!readOnly && (
                    <p>
                      Se a pessoa não usa o app ou não recebe notificações, avise por WhatsApp
                      {memberExtras ? ' ou use “Copiar link”.' : '.'}
                    </p>
                  )}
                </div>
              )}
              {memberExtras?.(member)}

              <div className="flex flex-wrap items-center gap-2">
                {phone && (
                  <a
                    href={`https://wa.me/${phone}${
                      !readOnly && member.previousInstrument && member.status === 'PENDING'
                        ? `?text=${encodeURIComponent(
                            `Olá, ${name}! Sua função em "${event.title}" (${formatDate(event.date)}) mudou de ${member.previousInstrument} para ${member.instrument}. Pode confirmar de novo?`,
                          )}`
                        : ''
                    }`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 font-semibold text-emerald-700"
                  >
                    WhatsApp <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {!readOnly && !member.user.removedAt && (
                  <button
                    type="button"
                    onClick={() => onPreviewInvite(member)}
                    title="Abrir o convite como este voluntário veria"
                    className="rounded-md border border-slate-200 bg-white px-2 py-1 font-semibold text-indigo-700"
                  >
                    Ver convite
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
