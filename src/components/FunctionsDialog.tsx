import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pencil, X } from 'lucide-react';
import type { InstrumentType } from '../types';
import { INSTRUMENTS } from '../services/autoSchedule';

/** As funções da pessoa como etiquetas; tocar abre a janela de escolha. */
export const FunctionsButton = ({ name, instruments, onClick }: { name: string; instruments: InstrumentType[]; onClick: () => void }) => (
  <button
    type="button"
    aria-haspopup="dialog"
    aria-label={`Alterar funções de ${name}: ${instruments.join(', ')}`}
    onClick={onClick}
    className="flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-left text-xs hover:border-indigo-300"
  >
    <span className="flex min-w-0 flex-wrap gap-1">
      {instruments.map((i) => (
        <span key={i} className="rounded-md bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700">
          {i}
        </span>
      ))}
    </span>
    <span className="flex shrink-0 items-center gap-1 text-[11px] font-bold text-indigo-700">
      <Pencil className="h-3 w-3" /> Alterar
    </span>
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

/**
 * Janela para marcar as funções de uma pessoa: folha embaixo no celular, centralizada no
 * computador. O <dialog> modal fica acima da janela da escala, prende o foco e fecha com Esc.
 * Vai para o <body> para Enter não enviar o formulário do culto.
 */
export const FunctionsDialog: React.FC<FunctionsDialogProps> = ({ name, own, initial, version, hint, emptyLabel, onConfirm, onCancel }) => {
  const [marked, setMarked] = useState<InstrumentType[]>(initial);
  const [seen, setSeen] = useState(version);
  const [stale, setStale] = useState(false);
  if (version !== seen) {
    setSeen(version);
    setMarked(initial);
    setStale(true);
  }
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    dialog.showModal();
    dialog.querySelector<HTMLInputElement>('input')?.focus();
    return () => {
      dialog.close();
      opener?.focus();
    };
  }, []);

  const others = [...new Set([...INSTRUMENTS, ...initial])].filter((i) => !own.includes(i));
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

  return createPortal(
    <dialog
      ref={ref}
      aria-label={`Funções de ${name}`}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      // O navegador pode fechar mesmo assim (Esc repetido).
      onClose={() => !ref.current?.open && onCancel()}
      onClick={(e) => e.target === ref.current && onCancel()}
      className="fixed inset-0 m-0 mt-auto max-h-[85dvh] w-full max-w-full flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/60 open:flex sm:m-auto sm:max-w-sm sm:rounded-2xl"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <h3 className="min-w-0 break-words text-sm font-bold text-slate-900">Funções de {name}</h3>
        <button type="button" aria-label="Fechar" onClick={onCancel} className="shrink-0 rounded-lg p-2 text-slate-500">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="min-h-0 space-y-3 overflow-y-auto p-4">
        {stale && (
          <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] font-semibold text-amber-800">
            As funções desta pessoa mudaram enquanto a janela estava aberta. As marcas foram atualizadas: confira antes de confirmar.
          </p>
        )}
        {group('Funções da pessoa', own)}
        {group('Outras funções', others)}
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
    </dialog>,
    document.body,
  );
};
