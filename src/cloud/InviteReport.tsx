import { X } from 'lucide-react';
import type { WorshipEvent } from '../types';
import type { InviteOutcome, InviteResult } from './server';

const LABELS: Record<InviteResult['status'], { text: string; style: string }> = {
  SENT: { text: 'Enviado', style: 'bg-emerald-50 text-emerald-700' },
  SIMULATED: { text: 'Simulado (não saiu)', style: 'bg-amber-50 text-amber-800' },
  FAILED: { text: 'Falhou', style: 'bg-rose-50 text-rose-700' },
  SKIPPED: { text: 'Não enviado', style: 'bg-amber-50 text-amber-800' },
};

const REASONS: Record<string, string> = {
  no_email: 'sem e-mail válido no cadastro',
  not_sendable: 'o culto já começou ou a escala saiu do ar',
  daily_limit: 'limite diário de e-mails atingido',
  recipient_limit: 'este endereço já recebeu o máximo de e-mails de hoje',
  link_failed: 'não foi possível criar o link',
};

/** Resumo sem exagero: só conta como enviado o que saiu. */
export function inviteSummary(outcome: InviteOutcome): string {
  if (outcome.ok === false) return outcome.message;
  const total = outcome.results.length;
  const count = (status: InviteResult['status']) => outcome.results.filter((r) => r.status === status).length;
  if (total === 0) return 'Ninguém escalado para receber convite.';
  if (count('SIMULATED') === total) return 'Modo teste: nenhum e-mail saiu.';
  const rest = [
    count('FAILED') && `${count('FAILED')} com falha`,
    count('SKIPPED') && `${count('SKIPPED')} não enviado(s)`,
    count('SIMULATED') && `${count('SIMULATED')} simulado(s)`,
  ].filter(Boolean);
  return `Convites enviados: ${count('SENT')} de ${total}${rest.length ? ` (${rest.join(', ')})` : ''}.`;
}

export function InviteReport({
  event,
  outcome,
  onClose,
}: {
  event: WorshipEvent;
  outcome: InviteOutcome;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-slate-900/60 p-3">
      <div role="dialog" aria-label="Resultado dos convites" className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Escala publicada</h3>
            <p className="text-xs text-slate-500">{event.title}</p>
          </div>
          <button onClick={onClose} aria-label="Fechar resultado" className="rounded-lg border border-slate-200 p-1.5 text-slate-500">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-3 overflow-y-auto p-5 text-xs">
          <p className="text-sm font-semibold text-slate-800">{inviteSummary(outcome)}</p>
          {outcome.ok ? (
            <ul className="space-y-2">
              {outcome.results.map((result) => (
                <li key={result.eventMemberId} className="flex items-start justify-between gap-3">
                  <span className="text-slate-700">
                    {event.members.find((m) => m.id === result.eventMemberId)?.user.name}
                    {result.error && <span className="block text-slate-500">{REASONS[result.error] ?? result.error}</span>}
                  </span>
                  <span className={`shrink-0 rounded-md px-2 py-0.5 font-bold ${LABELS[result.status].style}`}>
                    {LABELS[result.status].text}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-slate-600">Avise a equipe por outro meio, ou copie o link de confirmação de cada pessoa na aba Equipe.</p>
          )}
        </div>
      </div>
    </div>
  );
}
