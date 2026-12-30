import React, { useContext, useState } from 'react';
import { Pencil } from 'lucide-react';
import type { InstrumentType } from '../types';
import { functionGroups, functionsOf } from '../services/ministry';
import { FunctionOptions, MinistryKind } from './functionOptions';
import { Sheet } from './Sheet';
import { functionIcon } from './functionIcons';

/** As funções da pessoa como etiquetas; tocar abre a janela de escolha. */
export const FunctionsButton = ({ name, instruments, onClick }: { name: string; instruments: InstrumentType[]; onClick: () => void }) => (
  <button
    type="button"
    aria-haspopup="dialog"
    aria-label={`Alterar funções de ${name}: ${instruments.join(', ') || 'sem função definida'}`}
    onClick={onClick}
    className="flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-left text-xs hover:border-indigo-300"
  >
    <span className="flex min-w-0 flex-wrap gap-1">
      {!instruments.length && <span className="font-semibold text-amber-800">Sem função definida</span>}
      {instruments.map((i) => {
        const Icon = functionIcon(i);
        return (
          <span key={i} className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700">
            <Icon className="h-3.5 w-3.5" />
            {i}
          </span>
        );
      })}
    </span>
    <Pencil aria-hidden className="h-3.5 w-3.5 shrink-0 text-indigo-700" />
  </button>
);

interface FunctionsDialogProps {
  name: string;
  /** Funções do cadastro da pessoa: aparecem primeiro. */
  own: InstrumentType[];
  initial: InstrumentType[];
  /** Funções da pessoa no culto: se mudarem com a janela aberta, as marcas recomeçam. */
  version: string;
  hint: string;
  /** Sem nada marcado: o texto do botão. Sem ele, confirmar fica desligado. */
  emptyLabel?: string;
  onConfirm: (instruments: InstrumentType[]) => void;
  onCancel: () => void;
}

/** Janela para marcar as funções de uma pessoa. */
export const FunctionsDialog: React.FC<FunctionsDialogProps> = ({ name, own, initial, version, hint, emptyLabel, onConfirm, onCancel }) => {
  const [marked, setMarked] = useState<InstrumentType[]>(initial);
  const [seen, setSeen] = useState(version);
  const [stale, setStale] = useState(false);
  if (version !== seen) {
    setSeen(version);
    setMarked(initial);
    setStale(true);
  }
  const options = useContext(FunctionOptions);
  const type = useContext(MinistryKind);
  const offered = (i: InstrumentType) => !own.includes(i) && (options.includes(i) || initial.includes(i));
  const group = (title: string, list: InstrumentType[]) =>
    list.length > 0 && (
      <fieldset className="space-y-1">
        <legend className="mb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">{title}</legend>
        <div className="grid grid-cols-2 gap-1.5">
          {list.map((i) => {
            const on = marked.includes(i);
            return (
              <label
                key={i}
                className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-xs font-semibold text-slate-900 ${
                  on ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white'
                }`}
              >
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => setMarked(on ? marked.filter((m) => m !== i) : [...marked, i])}
                  className="h-4 w-4 shrink-0 accent-indigo-600"
                />
                <span className="min-w-0 break-words">{i}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
    );

  return (
    <Sheet label={`Funções de ${name}`} title={`Funções de ${name}`} onClose={onCancel} initialFocus="input">
      <div className="min-h-0 space-y-3 overflow-y-auto p-4">
        {stale && (
          <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] font-semibold text-amber-800">
            As funções desta pessoa mudaram enquanto a janela estava aberta. As marcas foram atualizadas: confira antes de confirmar.
          </p>
        )}
        {group('Funções da pessoa', own)}
        {functionGroups(type).map((g) => (
          <React.Fragment key={g.title}>{group(g.title, g.functions.filter(offered))}</React.Fragment>
        ))}
        {group('Outras funções', initial.filter((i) => !own.includes(i) && !functionsOf(type).includes(i)))}
      </div>
      <div className="safe-area-pb shrink-0 space-y-2 border-t border-slate-200 bg-slate-50 px-4 pt-3">
        <p aria-live="polite" className="text-[11px] text-slate-600">
          {marked.length || emptyLabel ? hint : 'Marque ao menos uma função. Para tirar da escala, use a lixeira.'}
        </p>
        <div className="flex gap-2 pb-2">
          <button type="button" onClick={onCancel} className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700">
            Cancelar
          </button>
          <button
            type="button"
            disabled={!marked.length && !emptyLabel}
            onClick={() => onConfirm(marked)}
            className="flex-1 rounded-lg bg-indigo-600 px-3 py-2.5 text-xs font-bold text-white disabled:opacity-50"
          >
            {!marked.length && emptyLabel ? emptyLabel : 'Confirmar'}
          </button>
        </div>
      </div>
    </Sheet>
  );
};
