import React from 'react';

/** Caixa de aceite, sempre sobre o fundo escuro da entrada. Os links abrem em outra aba. */
export const TermsCheckbox = ({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) => (
  <label className="flex items-start gap-2.5 text-xs leading-relaxed text-white/70">
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-500"
    />
    <span>
      Li e aceito os{' '}
      <a className="font-bold text-indigo-300 underline" href="/termos" target="_blank" rel="noreferrer">Termos de uso</a>
      {' '}e a{' '}
      <a className="font-bold text-indigo-300 underline" href="/privacidade" target="_blank" rel="noreferrer">
        Política de privacidade
      </a>.
    </span>
  </label>
);
