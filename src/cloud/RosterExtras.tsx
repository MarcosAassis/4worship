// Ações da liderança em cada pessoa da escala: link de confirmação e falta.
import { useState } from 'react';
import type { ScheduleMember } from '../types';

export function RosterExtras({
  member,
  canManage,
  canLink,
  canMarkNoShow,
  onCreateLink,
  onRevoke,
  onNoShow,
}: {
  member: ScheduleMember;
  canManage: boolean;
  canLink: boolean;
  canMarkNoShow: boolean;
  onCreateLink: () => Promise<string | null>;
  onRevoke: () => void;
  onNoShow: (value: boolean) => void;
}) {
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const action = 'font-semibold text-indigo-700 underline underline-offset-2';

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // Sem permissão: o endereço fica visível para copiar à mão.
      setCopied(false);
    }
  };

  return (
    <div className="mt-1 space-y-1 text-[11px] font-medium">
      {member.noShowAt && member.status !== 'DECLINED' && (
        <span className="inline-block rounded-md bg-rose-50 px-1.5 py-0.5 font-bold text-rose-700">Faltou sem avisar</span>
      )}
      {canManage && (
        <div className="flex max-w-[240px] flex-wrap gap-x-3 gap-y-1">
          {canLink && (
            <>
              <button
                type="button"
                className={action}
                onClick={async () => {
                  setCopied(false);
                  const created = await onCreateLink();
                  setLink(created);
                  if (created) await copy(created);
                }}
              >
                Copiar link
              </button>
              <button
                type="button"
                className="font-semibold text-slate-500 underline underline-offset-2"
                onClick={() => {
                  if (!confirm('Cancelar os links de confirmação desta pessoa, inclusive o do e-mail?')) return;
                  setLink(null);
                  onRevoke();
                }}
              >
                Revogar links
              </button>
            </>
          )}
          {canMarkNoShow && (
            <button type="button" className={action} onClick={() => onNoShow(!member.noShowAt)}>
              {member.noShowAt ? 'Desfazer falta' : 'Registrar falta'}
            </button>
          )}
        </div>
      )}
      {link && (
        <div className="max-w-[240px] space-y-1">
          <p role="status" className="text-slate-600">{copied ? 'Link copiado.' : 'Selecione e copie o link:'}</p>
          <input
            readOnly
            aria-label="Link de confirmação"
            value={link}
            onFocus={(e) => e.target.select()}
            className="w-full rounded-md border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-700"
          />
        </div>
      )}
    </div>
  );
}
