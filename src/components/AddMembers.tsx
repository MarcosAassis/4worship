import React, { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import type { ScheduleMember, User, WorshipEvent } from '../types';
import { newId } from '../services/ids';
import { choiceMembers, unavailability, type Choice } from '../services/roster';
import { MemberPicker } from './MemberPicker';

interface AddMembersProps {
  event: WorshipEvent;
  events: WorshipEvent[];
  users: User[];
  today: string;
  onAdd: (members: ScheduleMember[]) => void;
}

export const memberIds = () => ({ id: newId('mem'), token: `tok_${Math.random().toString(36).slice(2, 11)}` });

/** Numa escala já criada: escolhe várias pessoas e confirma de uma vez. */
export const AddMembers: React.FC<AddMembersProps> = ({ event, events, users, today, onAdd }) => {
  const [chosen, setChosen] = useState<Choice[]>([]);
  const [addedIds, setAddedIds] = useState<string[]>([]);
  // Conta só o que continua na escala: se a gravação for recusada, o aviso some.
  const added = new Set(event.members.filter((m) => addedIds.includes(m.id)).map((m) => m.userId)).size;

  const members = choiceMembers(chosen, users, event, memberIds);
  // Falta escolher função, ou a escolhida já está na escala (mudou em outro aparelho).
  const incomplete = chosen.some((c) =>
    c.instruments.some((i) => !i || event.members.some((m) => m.userId === c.userId && m.instrument === i)),
  );
  const conflicts = chosen.filter((c) => {
    const user = users.find((u) => u.id === c.userId);
    return user && unavailability(user, event, events);
  }).length;

  const confirmChoices = () => {
    onAdd(members);
    setAddedIds(members.map((m) => m.id));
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

      <button
        type="button"
        onClick={confirmChoices}
        disabled={!members.length || incomplete}
        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-700 disabled:opacity-50"
      >
        <Check className="h-4 w-4" />
        {chosen.length > 1 ? `Adicionar ${chosen.length} pessoas` : chosen.length ? 'Adicionar 1 pessoa' : 'Marque as pessoas'}
      </button>
    </section>
  );
};
