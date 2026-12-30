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
  // Uma por culto: a resposta vale para todas as funções da pessoa.
  const mine = events.flatMap((event) => {
    if (event.date < today) return [];
    const lines = event.members.filter((m) => m.userId === userId);
    const changed = lines.filter((m) => m.previousInstrument && m.status === 'PENDING');
    return changed.length ? [{ event, changed }] : [];
  });
  if (!mine.length) return null;
  return (
    <section aria-label="Mudanças na sua função" className="space-y-2">
      {mine.map(({ event, changed }) => (
        <button
          key={event.id}
          type="button"
          onClick={() => onOpen(event)}
          className="block w-full rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left text-xs text-amber-800"
        >
          <strong className="block">Sua função mudou em {event.title} · {formatDate(event.date)}</strong>
          {changed.map((m) => `${m.previousInstrument} → ${m.instrument}`).join(', ')}. Toque para confirmar de novo.
        </button>
      ))}
    </section>
  );
};
