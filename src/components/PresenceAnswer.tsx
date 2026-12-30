import React, { useState } from 'react';
import { Check, X } from 'lucide-react';

/** Confirmar presença ou avisar que não pode, com justificativa. */
export const PresenceAnswer: React.FC<{
  onRespond: (status: 'CONFIRMED' | 'DECLINED', reason?: string) => void;
}> = ({ onRespond }) => {
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');

  if (declining) {
    return (
      <div className="space-y-2 text-xs">
        <textarea
          rows={2}
          maxLength={500}
          aria-label="Justificativa"
          placeholder="Por que não pode?"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-white p-2 text-slate-900"
        />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setDeclining(false)} className="px-3 py-2 font-semibold text-slate-600">
            Cancelar
          </button>
          <button
            type="button"
            disabled={!reason.trim()}
            onClick={() => {
              setDeclining(false);
              onRespond('DECLINED', reason.trim());
            }}
            className="rounded-lg bg-rose-600 px-3 py-2 font-bold text-white disabled:opacity-40"
          >
            Enviar recusa
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex gap-2 text-xs">
      <button
        type="button"
        onClick={() => onRespond('CONFIRMED')}
        className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-2 py-2 font-bold text-white"
      >
        <Check className="h-4 w-4 shrink-0" />
        Confirmar presença
      </button>
      <button
        type="button"
        onClick={() => {
          setReason('');
          setDeclining(true);
        }}
        className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white px-2 py-2 font-bold text-rose-700"
      >
        <X className="h-4 w-4 shrink-0" />
        Não posso
      </button>
    </div>
  );
};
