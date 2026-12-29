import React, { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import type { ScheduleMember, User, WorshipEvent } from '../types';
import { newId } from '../services/ids';
import { hasStarted } from '../services/dates';
import { applyChoices, unavailability, type Choice } from '../services/roster';
import { MemberPicker } from './MemberPicker';

interface AddMembersProps {
  event: WorshipEvent;
  events: WorshipEvent[];
  users: User[];
  today: string;
  /** Recebe a equipe inteira, já com as trocas. */
  onSave: (members: ScheduleMember[]) => void;
  /** Linhas com pedido de substituição em aberto. */
  openRequests?: Set<string>;
  timeZone?: string;
  onFunctionChanged?: (memberId: string) => void;
}

export const memberIds = () => ({ id: newId('mem'), token: `tok_${Math.random().toString(36).slice(2, 11)}` });

/** Numa escala já criada: escolhe várias pessoas e confirma de uma vez. */
export const AddMembers: React.FC<AddMembersProps> = ({
  event,
  events,
  users,
  today,
  onSave,
  openRequests,
  timeZone,
  onFunctionChanged,
}) => {
  const [chosen, setChosen] = useState<Choice[]>([]);
  const [addedIds, setAddedIds] = useState<string[]>([]);
  const [changed, setChanged] = useState<ScheduleMember[]>([]);
  // Conta só o que continua na escala: se a gravação for recusada, o aviso some.
  const current: ScheduleMember[] = event.members;
  const added = new Set(current.filter((m) => addedIds.includes(m.id)).map((m) => m.userId)).size;
  const swapped = changed.filter((c) => current.some((m) => m.id === c.id && m.instrument === c.instrument)).length;

  const started = hasStarted(event, timeZone);
  const members = applyChoices(chosen, users, event, memberIds, started);
  const fresh = members.filter((m) => !current.some((old) => old.id === m.id));
  const moved = members.filter((m) => current.some((old) => old.id === m.id && old.instrument !== m.instrument));
  const gone = current.filter((old) => !members.some((m) => m.id === old.id));
  const nothing = !fresh.length && !moved.length && !gone.length;
  const incomplete = chosen.some((c) => c.instruments.some((i) => !i));
  const conflicts = chosen.filter((c) => {
    const user = users.find((u) => u.id === c.userId);
    return user && unavailability(user, event, events);
  }).length;

  const confirmChoices = () => {
    const warnings = [
      ...moved.map((m) => {
        const old = current.find((o) => o.id === m.id)!;
        const again = !started && old.status !== 'PENDING' ? ' A presença volta para Pendente.' : '';
        const request = openRequests?.has(m.id) ? ' O pedido de substituição será cancelado.' : '';
        return again || request ? `${m.user.name}: ${old.instrument} → ${m.instrument}.${again}${request}` : '';
      }),
      ...gone.map((m) =>
        m.status !== 'PENDING' || m.noShowAt || m.notifiedAt || m.linkedAt || event.status !== 'DRAFT'
          ? `${m.user.name} deixa de ser ${m.instrument}: a resposta e o link dessa função se perdem.`
          : '',
      ),
    ].filter(Boolean);
    if (warnings.length && !confirm(`${warnings.join('\n')}\n\nContinuar?`)) return;
    onSave(members);
    moved.filter((m) => m.previousInstrument).forEach((m) => onFunctionChanged?.(m.id));
    setAddedIds(fresh.map((m) => m.id));
    setChanged(moved);
    setChosen([]);
  };

  return (
    <section aria-label="Adicionar pessoas" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
      <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-800">
        <Plus className="h-4 w-4 text-indigo-600" />
        Adicionar pessoas
      </h4>

      <MemberPicker
        users={users}
        event={event}
        events={events}
        today={today}
        chosen={chosen}
        onChange={(next) => {
          setChosen(next);
          setAddedIds([]);
          setChanged([]);
        }}
      />

      {conflicts > 0 && (
        <p className="text-[11px] font-semibold text-amber-800">
          {conflicts === 1 ? '1 pessoa marcada está indisponível.' : `${conflicts} pessoas marcadas estão indisponíveis.`}
        </p>
      )}
      {incomplete && <p className="text-[11px] font-semibold text-amber-800">Escolha a função de cada pessoa marcada.</p>}
      {added > 0 && (
        <p role="status" className="text-[11px] font-semibold text-emerald-700">
          {added === 1 ? '1 pessoa adicionada à escala.' : `${added} pessoas adicionadas à escala.`}
          {event.status === 'PUBLISHED' && event.date >= today && ' Use “Publicar e enviar” para convidar.'}
        </p>
      )}

      {swapped > 0 && (
        <p role="status" className="text-[11px] font-semibold text-emerald-700">
          {swapped === 1 ? '1 função trocada.' : `${swapped} funções trocadas.`}
        </p>
      )}

      <button
        type="button"
        onClick={confirmChoices}
        disabled={nothing || incomplete}
        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-700 disabled:opacity-50"
      >
        <Check className="h-4 w-4" />
        {!chosen.length
          ? 'Marque as pessoas'
          : moved.length || gone.length
            ? 'Salvar alterações'
            : nothing
              ? 'Nada para mudar'
              : chosen.length > 1
                ? `Adicionar ${chosen.length} pessoas`
                : 'Adicionar 1 pessoa'}
      </button>
    </section>
  );
};
