// Etapas numeradas, usadas para criar e para editar uma escala.
import React from 'react';
import { Check } from 'lucide-react';

export const StepTabs: React.FC<{ steps: string[]; current: number; onSelect: (step: number) => void }> = ({
  steps,
  current,
  onSelect,
}) => (
  <ol className="flex flex-shrink-0 gap-1 border-b border-slate-200 px-3 py-2">
    {steps.map((label, i) => (
      <li key={label} className="flex-1">
        <button
          type="button"
          aria-current={i === current ? 'step' : undefined}
          onClick={() => onSelect(i)}
          className={`flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold ${
            i === current ? 'bg-indigo-600 text-white' : i < current ? 'text-indigo-700' : 'text-slate-500'
          }`}
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full border border-current text-[10px]">
            {i < current ? <Check className="h-3 w-3" /> : i + 1}
          </span>
          {label}
        </button>
      </li>
    ))}
  </ol>
);
