import React from 'react';
import { missingRehearsalDate, rehearsalAfterEvent, type Rehearsal } from '../services/rehearsal';

const input =
  'w-full min-w-0 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500';
const label = 'block text-xs font-semibold text-slate-700 mb-1';

export const RehearsalFields = ({
  value,
  eventDate,
  onChange,
}: {
  value: Rehearsal;
  eventDate: string;
  onChange: (patch: Rehearsal) => void;
}) => (
  <div role="group" aria-label="Ensaio" className="min-w-0 space-y-2 rounded-xl border border-slate-200 p-3">
    <p className="text-xs font-bold text-slate-700">Ensaio (opcional)</p>
    <div className="grid grid-cols-2 gap-3">
      <label className="min-w-0">
        <span className={label}>Dia do ensaio</span>
        <input
          type="date"
          value={value.rehearsalDate ?? ''}
          onChange={(e) => onChange({ rehearsalDate: e.target.value })}
          className={input}
        />
      </label>
      <label className="min-w-0">
        <span className={label}>Horário do ensaio</span>
        <input
          type="time"
          value={value.rehearsalTime ?? ''}
          onChange={(e) => onChange({ rehearsalTime: e.target.value })}
          className={input}
        />
      </label>
    </div>
    <label className="block">
      <span className={label}>Local do ensaio</span>
      <input
        type="text"
        maxLength={120}
        value={value.rehearsalLocation ?? ''}
        onChange={(e) => onChange({ rehearsalLocation: e.target.value })}
        placeholder="Ex: Sala de música"
        className={input}
      />
    </label>
    {missingRehearsalDate(value) && (
      <p role="alert" className="text-[11px] font-semibold text-rose-700">
        Informe o dia do ensaio: sem ele, o horário e o local não são salvos.
      </p>
    )}
    {rehearsalAfterEvent({ ...value, date: eventDate }) && (
      <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] font-semibold text-amber-800">
        O ensaio está depois do dia da escala. Confira se é isso mesmo.
      </p>
    )}
    {(value.rehearsalDate || value.rehearsalTime || value.rehearsalLocation) && (
      <button
        type="button"
        onClick={() => onChange({ rehearsalDate: '', rehearsalTime: '', rehearsalLocation: '' })}
        className="text-xs font-semibold text-rose-700 underline"
      >
        Remover ensaio
      </button>
    )}
  </div>
);
