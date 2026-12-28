// Escolha do período de cobrança, usada na seção Plano e na página de planos.
import React from 'react';
import { PERIODS, type PeriodId } from '../config/legal';

export const PeriodPicker: React.FC<{
  value: PeriodId;
  /** Só estes aparecem; com um só, não há o que escolher. */
  available: PeriodId[];
  onChange: (period: PeriodId) => void;
}> = ({ value, available, onChange }) =>
  available.length < 2 ? null : (
    <div role="group" aria-label="Período de cobrança" className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 sm:grid-cols-4">
      {PERIODS.filter((period) => available.includes(period.id)).map((period) => (
        <button
          key={period.id}
          type="button"
          aria-pressed={value === period.id}
          onClick={() => onChange(period.id)}
          className={`rounded-lg px-2 py-2 text-xs font-bold transition ${
            value === period.id ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {period.name}
        </button>
      ))}
    </div>
  );
