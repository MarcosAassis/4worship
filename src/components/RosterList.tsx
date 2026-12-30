import React, { useState } from 'react';
import { Check, Clock, Trash2, X } from 'lucide-react';
import type { AttendanceStatus, InstrumentType, ScheduleMember, User, WorshipEvent } from '../types';
import { Avatar } from './Avatar';
import { hasStarted } from '../services/dates';
import { applyChoices, byPerson, changeWarnings, functionChangeText, heldInstruments, heldKey, personStatus, unavailability } from '../services/roster';
import { FunctionsButton, FunctionsDialog } from './FunctionsDialog';
import { FunctionMark } from './functionIcons';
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

const STATUS: Record<AttendanceStatus, { text: string; tone: string; badge: string }> = {
  CONFIRMED: { text: 'Confirmado', tone: 'text-emerald-700', badge: 'bg-emerald-600' },
  PENDING: { text: 'Aguardando', tone: 'text-amber-700', badge: 'bg-amber-600' },
  DECLINED: { text: 'Não pode', tone: 'text-rose-700', badge: 'bg-rose-600' },
};
const BADGE = { CONFIRMED: Check, PENDING: Clock, DECLINED: X };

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
  /** Pessoa com o cartão aberto: as ações ficam escondidas até tocar na linha. */
  const [opened, setOpened] = useState('');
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

      <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white empty:hidden">
        {byPerson(members).map((lines) => {
          const { userId, user: person } = lines[0];
          const user = users.find((u) => u.id === userId);
          const blocked = user && unavailability(user, event, events);
          const name = person.name;
          const held = heldInstruments(event, userId);
          const editable = !readOnly && user && !user.removedAt && !person.removedAt;
          const status = personStatus(lines);
          const reason = lines.find((m) => m.status === 'DECLINED' && m.declineReason)?.declineReason;
          const changed = status === 'PENDING' ? lines.filter((m) => m.previousInstrument && m.status === 'PENDING') : [];
          const open = opened === userId;
          const Badge = BADGE[status];
          return (
            <li key={userId} data-testid="roster-person" className="text-xs">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpened(open ? '' : userId)}
                className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left"
              >
                <span aria-hidden className="relative shrink-0">
                  <Avatar user={user ?? person} className="h-9 w-9 rounded-full bg-indigo-100 text-[11px] font-bold text-indigo-700" />
                  <span className={`absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full text-white ${STATUS[status].badge}`}>
                    <Badge className="h-2.5 w-2.5" />
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-slate-900">{name}</span>
                    {userId === currentUserId && (
                      <span className="shrink-0 rounded-full bg-indigo-50 px-1.5 text-[10px] font-bold text-indigo-700">você</span>
                    )}
                  </span>
                  <span className="block truncate text-[11px] text-slate-500">
                    <span className={`font-bold ${STATUS[status].tone}`}>{STATUS[status].text}</span> · {held.join(', ') || 'sem função'}
                  </span>
                  {(blocked || changed.length > 0) && (
                    <span className="block text-[11px] font-semibold text-amber-800">
                      ⚠️ {blocked ? 'Conflito de agenda' : 'Função mudou'}
                    </span>
                  )}
                </span>
                <span className="flex max-w-[35%] shrink-0 flex-wrap justify-end gap-1">
                  {held.map((i) => (
                    <FunctionMark key={i} name={i} />
                  ))}
                </span>
              </button>

              {open && (
                <div className="space-y-2 px-3 pb-3">
                  {!readOnly && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-pressed={status === 'CONFIRMED'}
                        aria-label={`Confirmar presença de ${name}`}
                        onClick={() => answer(userId, status === 'CONFIRMED' ? 'PENDING' : 'CONFIRMED')}
                        className={`flex min-h-9 items-center gap-1 rounded-lg border px-3 font-bold ${
                          status === 'CONFIRMED' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        <Check className="h-4 w-4" /> Confirmar
                      </button>
                      <button
                        type="button"
                        aria-pressed={status === 'DECLINED'}
                        aria-label={`Marcar que ${name} não pode`}
                        onClick={() => answer(userId, status === 'DECLINED' ? 'PENDING' : 'DECLINED')}
                        className={`flex min-h-9 items-center gap-1 rounded-lg border px-3 font-bold ${
                          status === 'DECLINED' ? 'border-rose-600 bg-rose-600 text-white' : 'border-rose-200 bg-rose-50 text-rose-700'
                        }`}
                      >
                        <X className="h-4 w-4" /> Não pode
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(lines)}
                        aria-label={`Retirar ${name}`}
                        title="Remover da escala"
                        className="ml-auto rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                  {editable && (
                    <FunctionsButton name={name} instruments={held} onClick={() => {
                      setLeft('');
                      setEditing({ id: userId, name });
                    }} />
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
                  {memberExtras?.(lines)}
                </div>
              )}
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
