import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface SheetProps {
  label: string;
  title: string;
  onClose: () => void;
  /** Seletor do que recebe o foco ao abrir; sem ele, o navegador escolhe. */
  initialFocus?: string;
  /** Tela inteira no celular e mais larga no computador. */
  full?: boolean;
  children: React.ReactNode;
}

/**
 * Janela: folha embaixo no celular, centralizada no computador. O <dialog> modal fica acima das
 * outras janelas, prende o foco e fecha com Esc. Vai para o <body> para Enter não enviar o
 * formulário de onde foi aberta.
 */
export const Sheet: React.FC<SheetProps> = ({ label, title, onClose, initialFocus, full, children }) => {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    dialog.showModal();
    if (initialFocus) dialog.querySelector<HTMLElement>(initialFocus)?.focus();
    return () => {
      dialog.close();
      opener?.focus();
    };
  }, []);

  // Os eventos de uma janela aberta por cima sobem pela árvore do React: cada uma trata só os seus.
  const own = (e: React.SyntheticEvent) => e.target === ref.current;

  return createPortal(
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        if (!own(e)) return;
        e.preventDefault();
        onClose();
      }}
      // O navegador pode fechar mesmo assim (Esc repetido).
      onClose={(e) => own(e) && !ref.current?.open && onClose()}
      onClick={(e) => own(e) && onClose()}
      className={`fixed inset-0 m-0 w-full max-w-full flex-col overflow-hidden border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/60 open:flex sm:m-auto sm:rounded-2xl ${
        full ? 'h-dvh max-h-dvh sm:h-[80dvh] sm:max-w-lg' : 'mt-auto max-h-[85dvh] rounded-t-2xl sm:max-w-sm'
      }`}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <h3 className="min-w-0 break-words text-sm font-bold text-slate-900">{title}</h3>
        <button type="button" aria-label="Fechar" onClick={onClose} className="shrink-0 rounded-lg p-2 text-slate-500">
          <X className="h-4 w-4" />
        </button>
      </div>
      {children}
    </dialog>,
    document.body,
  );
};
