import React, { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import type { ScheduleMember, User, WorshipEvent } from '../types';
import { newId } from '../services/ids';
import { hasStarted } from '../services/dates';
import { applyChoices, changeWarnings, currentChoices, unavailability, type Choice } from '../services/roster';
import { MemberPicker } from './MemberPicker';
import { Sheet } from './Sheet';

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
  const [open, setOpen] = useState(false);
  const [picked, setChosen] = useState<Choice[]>([]);
  const [dropped, setDropped] = useState<string[]>([]);
  const [addedIds, setAddedIds] = useState<string[]>([]);
  const [changed, setChanged] = useState<ScheduleMember[]>([]);
  // Conta só o que continua na escala: se a gravação for recusada, o aviso some.
  const current: ScheduleMember[] = event.members;
  const added = new Set(current.filter((m) => addedIds.includes(m.id)).map((m) => m.userId)).size;
  const swapped = changed.filter((c) => current.some((m) => m.id === c.id && m.instrument === c.instrument)).length;

  const chosen = currentChoices(picked, event);
  if (chosen.length !== picked.length) {
    setChosen(chosen);
    setDropped(picked.filter((c) => !chosen.includes(c)).map((c) => users.find((u) => u.id === c.userId)?.name ?? ''));
  }

  const started = hasStarted(event, timeZone);
  const members = applyChoices(chosen, users, event, memberIds, started);
  const fresh = members.filter((m) => !current.some((old) => old.id === m.id));
  const moved = members.filter((m) => current.some((old) => old.id === m.id && old.instrument !== m.instrument));
  const gone = current.filter((old) => !members.some((m) => m.id === old.id));
  const nothing = !fresh.length && !moved.length && !gone.length;
  const conflicts = chosen.filter((c) => {
    const user = users.find((u) => u.id === c.userId);
    return user && unavailability(user, event, events);
  }).length;

  const confirmChoices = () => {
    const warnings = changeWarnings(current, members, { started, published: event.status !== 'DRAFT', openRequests });
    if (warnings.length && !confirm(`${warnings.join('\n')}\n\nContinuar?`)) return;
    onSave(members);
    moved.filter((m) => m.previousInstrument).forEach((m) => onFunctionChanged?.(m.id));
    setAddedIds(fresh.map((m) => m.id));
    setChanged(moved);
    setChosen([]);
    setOpen(false);
  };

  // Fechar sem confirmar descarta o que foi marcado.
  const close = () => {
    setChosen([]);
    setOpen(false);
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setAddedIds([]);
          setChanged([]);
          setDropped([]);
        }}
        aria-haspopup="dialog"
        className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 text-sm font-bold text-indigo-700"
      >
        <Plus className="h-4 w-4" />
        Adicionar pessoas
      </button>

      {added > 0 && (
        <p role="status" className="text-[11px] font-semibold text-emerald-700">
          {added === 1 ? '1 pessoa adicionada à escala.' : `${added} pessoas adicionadas à escala.`}
          {event.status === 'PUBLISHED' && event.date >= today && ' Use “Avisar de novo” para avisar no celular.'}
        </p>
      )}

      {swapped > 0 && (
        <p role="status" className="text-[11px] font-semibold text-emerald-700">
          {swapped === 1 ? '1 função trocada.' : `${swapped} funções trocadas.`}
        </p>
      )}

      {open && (
        <Sheet label="Adicionar pessoas" title="Adicionar pessoas" onClose={close}>
          <div className="min-h-0 space-y-3 overflow-y-auto p-4">
            <MemberPicker
              users={users}
              event={event}
              events={events}
              today={today}
              chosen={chosen}
              tall
        hideHeld
              onChange={(next) => {
                setChosen(next);
                setDropped([]);
                setAddedIds([]);
                setChanged([]);
              }}
            />
          </div>
          <div className="safe-area-pb shrink-0 space-y-2 border-t border-slate-200 bg-white p-4">
            {conflicts > 0 && (
              <p className="text-[11px] font-semibold text-amber-800">
                {conflicts === 1 ? '1 pessoa marcada está indisponível.' : `${conflicts} pessoas marcadas estão indisponíveis.`}
              </p>
            )}
            {dropped.length > 0 && (
              <p role="status" className="text-[11px] font-semibold text-amber-800">
                As funções de {dropped.join(', ')} mudaram: a escolha que não tinha sido salva foi descartada.
              </p>
            )}
            <button
              type="button"
              onClick={confirmChoices}
              disabled={nothing}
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
          </div>
        </Sheet>
      )}
    </div>
  );
};
