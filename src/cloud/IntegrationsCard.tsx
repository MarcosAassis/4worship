// "Integrações e conta" na própria ficha: hoje, só a conta Google.
import React, { useId, useState } from 'react';
import { ChevronDown, Link2 } from 'lucide-react';
import { GoogleLink, type GoogleStatus } from './GoogleLink';

type Props = Omit<React.ComponentProps<typeof GoogleLink>, 'onStatus'>;

const SUMMARY: Record<Exclude<GoogleStatus, 'hidden'>, string> = {
  loading: 'Google: verificando…',
  error: 'Google: não foi possível verificar',
  connected: 'Google: conectado',
  disconnected: 'Google: não conectado',
};

export const IntegrationsCard: React.FC<Props> = (props) => {
  // Voltando do Google, abre já no resultado.
  const [open, setOpen] = useState(Boolean(props.returned));
  const [status, setStatus] = useState<GoogleStatus>(props.returned ? 'loading' : 'hidden');
  const id = useId();

  return (
    // Fechado ou escondido, o conteúdo continua montado: é ele que sabe o estado da conta.
    <section aria-label="Integrações e conta" hidden={status === 'hidden'} className="rounded-2xl border border-slate-200 bg-white">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left">
        <Link2 aria-hidden className="h-4 w-4 shrink-0 text-indigo-600" />
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-bold text-slate-900">Integrações e conta</span>
          <span className={`block text-[11px] font-semibold ${status === 'connected' ? 'text-emerald-700' : 'text-slate-500'}`}>
            {status !== 'hidden' && SUMMARY[status]}
          </span>
        </span>
        <ChevronDown aria-hidden className={`h-4 w-4 shrink-0 text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      <div id={id} hidden={!open} className="border-t border-slate-100 p-3">
        <GoogleLink {...props} onStatus={setStatus} />
      </div>
    </section>
  );
};
