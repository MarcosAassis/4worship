import React from 'react';
import type { WorshipEvent } from '../types';
import { formatDate } from '../services/dates';

/** Na tela inicial: avisa a pessoa que mudaram a função dela e falta confirmar. */
export const FunctionChanges: React.FC<{
  events: WorshipEvent[];
  userId: string;
  today: string;
  onOpen: (event: WorshipEvent) => void;
}> = ({ events, userId, today, onOpen }) => {
  const mine = events.flatMap((event) =>
    event.date < today
      ? []
      : event.members
          .filter((m) => m.userId === userId && m.previousInstrument && m.status === 'PENDING')
          .map((member) => ({ event, member })),
  );
  if (!mine.length) return null;
  return (
    <section aria-label="Mudanças na sua função" className="space-y-2">
      {mine.map(({ event, member }) => (
        <button
          key={member.id}
          type="button"
          onClick={() => onOpen(event)}
          className="block w-full rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left text-xs text-amber-800"
        >
          <strong className="block">Sua função mudou em {event.title} · {formatDate(event.date)}</strong>
          {member.previousInstrument} → {member.instrument}. Toque para confirmar de novo.
        </button>
      ))}
    </section>
  );
};
