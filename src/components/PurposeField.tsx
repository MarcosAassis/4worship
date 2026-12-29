import React from 'react';
import type { EventPurpose } from '../types';

/** Só na dança: apresentação leva músicas. */
export const PurposeField = ({ value, onChange }: { value?: EventPurpose; onChange: (purpose: EventPurpose) => void }) => (
  <div>
    <label className="mb-1 block text-xs font-bold text-slate-700">
      Tipo da escala
      <select
        value={value ?? 'service'}
        onChange={(e) => onChange(e.target.value as EventPurpose)}
        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900"
      >
        <option value="service">Culto</option>
        <option value="presentation">Apresentação</option>
      </select>
    </label>
    <p className="text-[11px] text-slate-500">
      {value === 'presentation' ? 'Apresentação: inclua as músicas na aba Repertório.' : 'Culto não precisa de música.'}
    </p>
  </div>
);
