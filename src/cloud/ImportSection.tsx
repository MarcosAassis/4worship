import React, { useState } from 'react';

export interface ImportResult {
  songs: number;
  events: number;
  skipped: string[];
  error?: string;
}

export const ImportSection: React.FC<{ onImport: (file: File) => Promise<ImportResult | null> }> = ({ onImport }) => {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  return (
    <section className="space-y-2 border-t border-slate-200 pt-5">
      <p className="text-sm font-bold text-slate-900">Importar dados.json</p>
      <p className="text-xs text-slate-500">
        Traz músicas e escalas do modo de teste. Só entra na escala quem já está na equipe, e o que já existe não é
        repetido.
      </p>
      <input
        type="file"
        accept="application/json,.json"
        aria-label="Arquivo dados.json"
        disabled={busy}
        className="block w-full text-xs text-slate-600"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setBusy(true);
          setResult(null);
          setResult(await onImport(file));
          setBusy(false);
        }}
      />
      {busy && <p className="text-xs font-semibold text-slate-500">Importando…</p>}
      {result && (
        <div role="status" className="space-y-1 text-xs">
          {result.error && <p className="font-bold text-rose-600">{result.error}</p>}
          <p className="font-bold text-slate-900">
            Gravadas: {result.songs} músicas e {result.events} escalas.
          </p>
          {result.skipped.length > 0 && (
            <ul className="max-h-40 list-disc overflow-y-auto pl-4 text-amber-700">
              {result.skipped.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};
