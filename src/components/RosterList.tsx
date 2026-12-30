import React, { useState } from 'react';
import { Check, MessageCircle, Trash2, X } from 'lucide-react';
import type { AttendanceStatus, InstrumentType, ScheduleMember, User, WorshipEvent } from '../types';
import { initials } from '../services/songMedia';
import { formatDate, hasStarted } from '../services/dates';
import { applyChoices, byPerson, changeWarnings, functionChangeText, heldInstruments, heldKey, personStatus, unavailability } from '../services/roster';
import { FunctionsButton, FunctionsDialog } from './FunctionsDialog';
import { functionIcon } from './functionIcons';
import { memberIds } from './AddMembers';

interface RosterListProps {
  event: WorshipEvent;
  events: WorshipEvent[];
  users: User[];
  readOnly: boolean;
  currentUserId?: string;
  onChange: (members: ScheduleMember[]) => void;
  /** Link e falta: um por pessoa, com as linhas de todas as funções dela. */
  memberExtras?: (lines: ScheduleMember[]) => React.ReactNode;
  /** Linhas com pedido de substituição em aberto. */
  openRequests?: Set<string>;
  timeZone?: string;
  /** Na nuvem: a função de quem já tinha respondido mudou (manda o aviso). */
  onFunctionChanged?: (memberId: string) => void;
}

const STATUS: Record<AttendanceStatus, { text: string; tone: string }> = {
  CONFIRMED: { text: 'Confirmado', tone: 'text-emerald-700' },
  PENDING: { text: 'Aguardando', tone: 'text-amber-700' },
  DECLINED: { text: 'Não pode', tone: 'text-rose-700' },
};

/** Quem está na escala: trocar função, presença e retirar. */
export const RosterList: React.FC<RosterListProps> = ({
  event,
  events,
  users,
  readOnly,
  currentUserId,
  onChange,
  memberExtras,
  openRequests,
  timeZone,
  onFunctionChanged,
}) => {
  // O projeto não tem os tipos do React, então as props chegam sem tipo.
  const members: ScheduleMember[] = event.members;
  /** A presença é da pessoa: grava em todas as funções dela. */
  const patch = (userId: string, changes: (member: ScheduleMember) => Partial<ScheduleMember>) =>
    onChange(members.map((m) => (m.userId === userId ? { ...m, ...changes(m) } : m)));

  /** Pessoa com a janela de funções aberta. */
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  /** Quem saiu da escala com a janela aberta: ela fecha e não reabre se a pessoa voltar. */
  const [left, setLeft] = useState('');
  if (editing && !members.some((m) => m.userId === editing.id)) {
    setEditing(null);
    setLeft(editing.name);
  }

  // As funções marcadas passam a ser as da pessoa; a linha trocada é a mesma, e o link vale.
  const changeFunctions = (userId: string, instruments: InstrumentType[]) => {
    const started = hasStarted(event, timeZone);
    const next = applyChoices([{ userId, instruments }], users, event, memberIds, started);
    const warnings = changeWarnings(members, next, { started, published: event.status !== 'DRAFT', openRequests });
    if (warnings.length && !confirm(`${warnings.join('\n')}\n\nContinuar?`)) return;
    setEditing(null);
    const moved = next.filter((m) => members.some((old) => old.id === m.id && old.instrument !== m.instrument));
    if (!moved.length && next.length === members.length) return;
    onChange(next);
    moved.filter((m) => m.previousInstrument).forEach((m) => onFunctionChanged?.(m.id));
  };

  const answer = (userId: string, next: AttendanceStatus) => {
    const respondedAt = new Date().toISOString();
    patch(userId, (m) => ({
      status: next,
      previousInstrument: undefined,
      respondedAt,
      // Quem avisou que não vai não tem falta.
      noShowAt: next === 'DECLINED' ? undefined : m.noShowAt,
    }));
  };

  const remove = (lines: ScheduleMember[]) => {
    const some = (test: (m: ScheduleMember) => unknown) => lines.some(test);
    const lost = [
      some((m) => m.status === 'CONFIRMED') && 'a presença confirmada',
      some((m) => m.status === 'DECLINED') && 'o aviso de que não pode',
      some((m) => m.noShowAt) && 'a falta registrada',
      some((m) => openRequests?.has(m.id)) && 'o pedido de substituição',
    ].filter(Boolean);
    // Pode haver link enviado ou copiado: ele deixa de valer.
    const linked = some((m) => m.notifiedAt || m.linkedAt) || event.status !== 'DRAFT';
    const lose =
      (lost.length ? ` Isso apaga ${lost.join(' e ')}.` : '') +
      (linked ? ' O link de confirmação desta pessoa deixa de valer.' : '');
    const { userId, user } = lines[0];
    const roles = lines.map((m) => m.instrument).join(', ');
    if (lose && !confirm(`Retirar ${user.name} (${roles}) da escala?${lose}`)) return;
    onChange(members.filter((m) => m.userId !== userId));
  };

  return (
    <div className="space-y-2">
      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">Equipe Escalada ({byPerson(members).length})</h4>

      {left && (
        <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] font-semibold text-amber-800">
          {left} saiu da escala enquanto a janela estava aberta. Nada foi alterado.
        </p>
      )}

      {!members.length && (
        <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs italic text-slate-500">
          Ninguém escalado ainda.
        </p>
      )}

      <ul className="space-y-2">
        {byPerson(members).map((lines) => {
          const { userId, user: person } = lines[0];
          const user = users.find((u) => u.id === userId);
          const blocked = user && unavailability(user, event, events);
          const phone = person.phone?.replace(/\D/g, '');
          const name = person.name;
          const held = heldInstruments(event, userId);
          const editable = !readOnly && user && !user.removedAt && !person.removedAt;
          const status = personStatus(lines);
          const reason = lines.find((m) => m.status === 'DECLINED' && m.declineReason)?.declineReason;
          const changed = status === 'PENDING' ? lines.filter((m) => m.previousInstrument && m.status === 'PENDING') : [];
          return (
            <li key={userId} data-testid="roster-person" className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-xs">
              <div className="flex items-center gap-2">
                <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-bold text-indigo-700">
                  {initials(name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-900">{name}</p>
                  <p className={`text-[11px] font-bold ${STATUS[status].tone}`}>{STATUS[status].text}</p>
                </div>
                {!readOnly && (
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      aria-pressed={status === 'CONFIRMED'}
                      aria-label={`Confirmar presença de ${name}`}
                      title="Confirmar"
                      onClick={() => answer(userId, status === 'CONFIRMED' ? 'PENDING' : 'CONFIRMED')}
                      className={`flex h-11 w-11 items-center justify-center rounded-xl border ${
                        status === 'CONFIRMED' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      <Check className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      aria-pressed={status === 'DECLINED'}
                      aria-label={`Marcar que ${name} não pode`}
                      title="Não pode"
                      onClick={() => answer(userId, status === 'DECLINED' ? 'PENDING' : 'DECLINED')}
                      className={`flex h-11 w-11 items-center justify-center rounded-xl border ${
                        status === 'DECLINED' ? 'border-rose-600 bg-rose-600 text-white' : 'border-rose-200 bg-rose-50 text-rose-700'
                      }`}
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                )}
              </div>

              {editable ? (
                <FunctionsButton name={name} instruments={held} onClick={() => {
                  setLeft('');
                  setEditing({ id: userId, name });
                }} />
              ) : (
                <div className="flex flex-wrap gap-1">
                  {held.map((i) => {
                    const Icon = functionIcon(i);
                    return (
                      <span key={i} className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700">
                        <Icon className="h-3.5 w-3.5" />
                        {i}
                      </span>
                    );
                  })}
                </div>
              )}
              {blocked && (
                <p className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                  ⚠️ Conflito de agenda
                  {!readOnly && `: ${blocked.text}${blocked.detail ? ` (${blocked.detail})` : ''}`}
                </p>
              )}

              {status === 'DECLINED' && reason && (!readOnly || userId === currentUserId) && (
                <p className="break-words text-[11px] font-medium text-rose-700">Motivo: {reason}</p>
              )}
              {changed.length > 0 && (
                <div role="status" className="space-y-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                  {changed.map((m) => (
                    <p key={m.id} className="font-semibold">{functionChangeText(m)}</p>
                  ))}
                  {!readOnly && (
                    <p>
                      Se a pessoa não usa o app ou não recebe notificações, avise por WhatsApp
                      {memberExtras ? ' ou use “Copiar link”.' : '.'}
                    </p>
                  )}
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">{memberExtras?.(lines)}</div>
                <div className="flex shrink-0 items-center gap-1">
                  {phone && (
                    <a
                      href={`https://wa.me/${phone}${
                        !readOnly && changed.length
                          ? `?text=${encodeURIComponent(
                              `Olá, ${name}! Sua função em "${event.title}" (${formatDate(event.date)}) mudou de ${changed.map((m) => m.previousInstrument).join(', ')} para ${changed.map((m) => m.instrument).join(', ')}. Pode confirmar de novo?`,
                            )}`
                          : ''
                      }`}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`WhatsApp de ${name}`}
                      title="WhatsApp"
                      className="rounded-lg p-2 text-emerald-700 hover:bg-emerald-50"
                    >
                      <MessageCircle className="h-4 w-4" />
                    </a>
                  )}
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => remove(lines)}
                      aria-label={`Retirar ${name}`}
                      title="Remover da escala"
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {editing && (() => {
        const user = users.find((u) => u.id === editing.id);
        if (!user) return null;
        return (
          <FunctionsDialog
            key={user.id}
            name={user.name}
            own={user.instruments}
            initial={heldInstruments(event, user.id)}
            version={heldKey(event, user.id)}
            hint="Fica só com o que estiver marcado. Marque mais de uma só se a pessoa for servir em todas."
            onConfirm={(instruments) => changeFunctions(user.id, instruments)}
            onCancel={() => setEditing(null)}
          />
        );
      })()}
    </div>
  );
};
