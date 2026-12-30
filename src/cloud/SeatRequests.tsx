// Pedido de mais vagas: o ministério pede, a igreja responde (migração 002700).
import React, { useEffect, useState } from 'react';
import { Minus, Plus, User } from 'lucide-react';
import { Sheet } from '../components/Sheet';
import { loadBilling } from './billing';
import { Failure, danger, field, primary, seatsText, secondary, useAction } from './Churches';
import { approvalText, maxGrant } from './churchSeats';
import * as api from './db';

const step =
  'flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-teal-600 text-teal-700 dark:text-teal-300 disabled:opacity-40';

const Stepper: React.FC<{ value: number; max: number; onChange: (value: number) => void }> = ({ value, max, onChange }) => (
  <div className="flex items-center justify-center gap-5">
    <button type="button" aria-label="Uma vaga a menos" disabled={value <= 1} onClick={() => onChange(value - 1)} className={step}>
      <Minus className="h-5 w-5" />
    </button>
    <p role="status" className="w-20 text-center text-4xl font-black text-slate-900">+{value}</p>
    <button type="button" aria-label="Uma vaga a mais" disabled={value >= max} onClick={() => onChange(value + 1)} className={step}>
      <Plus className="h-5 w-5" />
    </button>
  </div>
);

const RequestSheet: React.FC<{ organizationId: string; onSent: () => Promise<void>; onClose: () => void }> = ({
  organizationId,
  onSent,
  onClose,
}) => {
  const [amount, setAmount] = useState(1);
  const [note, setNote] = useState('');
  const { busy, error, run } = useAction();
  return (
    <Sheet label="Pedir mais vagas" title="Pedir mais vagas" onClose={onClose}>
      <form
        className="safe-area-pb min-h-0 space-y-4 overflow-y-auto p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await api.requestMoreSeats(organizationId, amount, note.trim() || null);
            await onSent();
          });
        }}
      >
        <p className="text-center text-sm font-bold text-slate-700">Quantas vagas a mais?</p>
        <Stepper value={amount} max={1000} onChange={setAmount} />
        <label className="block text-xs font-bold text-slate-700">
          Recado (opcional)
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} rows={3} className={field} />
        </label>
        <p className="text-xs text-slate-500">Quem responde pela igreja vê o recado e o seu nome.</p>
        <Failure message={error} />
        <button type="submit" disabled={busy} className={`${primary} w-full`}>
          {busy ? 'Enviando…' : `Pedir ${seatsText(amount)}`}
        </button>
      </form>
    </Sheet>
  );
};

/** Lado do ministério (só administrador): pedir, acompanhar e ver a resposta. */
export const MoreSeats: React.FC<{
  organizationId: string;
  /** O que mostrar enquanto o banco não tem a função. */
  fallback?: React.ReactNode;
}> = ({ organizationId, fallback = null }) => {
  /** undefined: ainda não se sabe, ou sem a migração. */
  const [request, setRequest] = useState<api.SeatRequestStatus | null | undefined>(undefined);
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useAction();
  const load = () => api.organizationSeatRequest(organizationId).then(setRequest, () => setRequest(undefined));
  useEffect(() => {
    void load();
  }, [organizationId]);

  if (request === undefined) return <>{fallback}</>;

  const dismiss = () =>
    void run(async () => {
      await api.cancelSeatRequest(organizationId);
      await load();
    });

  return (
    <div className="space-y-2">
      {request?.status === 'PENDING' && (
        <div role="status" className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
          <p className="text-sm font-bold text-amber-800">
            Pedido de {seatsText(request.amount)} a mais enviado. Falta a igreja responder.
          </p>
          {request.note && <p className="break-words text-xs text-slate-600">“{request.note}”</p>}
          <button
            type="button"
            disabled={busy}
            onClick={() => confirm('Cancelar o pedido de vagas?') && dismiss()}
            className={secondary}
          >
            Cancelar pedido
          </button>
        </div>
      )}
      {request && request.status !== 'PENDING' && (
        <div
          role="status"
          className={`space-y-2 rounded-xl border p-3 ${request.status === 'APPROVED' ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50'}`}
        >
          <p className={`text-sm font-bold ${request.status === 'APPROVED' ? 'text-emerald-800' : 'text-rose-800'}`}>
            {request.status === 'APPROVED'
              ? `A igreja aprovou ${seatsText(request.granted ?? request.amount)} a mais.`
              : `A igreja recusou o pedido de ${seatsText(request.amount)}.`}
          </p>
          <button type="button" disabled={busy} onClick={dismiss} className={secondary}>
            Ok, entendi
          </button>
        </div>
      )}
      {request?.status !== 'PENDING' && (
        <button type="button" onClick={() => setAsking(true)} className={`${primary} w-full`}>
          Pedir mais vagas
        </button>
      )}
      <Failure message={error} />
      {asking && (
        <RequestSheet
          organizationId={organizationId}
          onClose={() => setAsking(false)}
          onSent={async () => {
            await load();
            setAsking(false);
          }}
        />
      )}
    </div>
  );
};

/** Na tela da equipe: aparece para o administrador quando as vagas do ministério (na igreja) acabam. */
export const FullTeamNotice: React.FC<{ organizationId: string; teamSize: number; churchVersion: number }> = ({
  organizationId,
  teamSize,
  churchVersion,
}) => {
  const [full, setFull] = useState(false);
  useEffect(() => {
    let alive = true;
    void loadBilling(organizationId).then((status) => {
      if (!alive) return;
      setFull(Boolean(status?.church && status.church.capacity !== null && status.limit !== null && status.people >= status.limit));
    });
    return () => {
      alive = false;
    };
  }, [organizationId, teamSize, churchVersion]);
  if (!full) return null;
  return (
    <div className="mb-4 space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3">
      <p className="text-sm font-bold text-amber-800">Equipe completa: todas as vagas deste ministério estão em uso.</p>
      <MoreSeats organizationId={organizationId} />
    </div>
  );
};

/** Um pedido visto pela igreja. */
const ChurchSeatRequest: React.FC<{
  request: api.SeatRequest;
  available: number | null;
  answers: boolean;
  /** A igreja passou a não ter limite: não há o que aprovar, só dispensar. */
  unlimited: boolean;
  onAnswered: () => Promise<void>;
}> = ({ request, available, answers, unlimited, onAnswered }) => {
  const max = maxGrant(request.amount, available);
  const [picked, setPicked] = useState<number | null>(null);
  const count = Math.max(1, Math.min(picked ?? request.amount, max));
  const { busy, error, run } = useAction();
  const answer = (approve: boolean) => {
    const question = approve
      ? approvalText(request.name, request, count, available)
      : `Recusar o pedido de ${request.name}?`;
    if (!confirm(question)) return;
    void run(async () => {
      try {
        if (approve) await api.approveSeatRequest(request.organization_id, count);
        else await api.declineSeatRequest(request.organization_id);
      } finally {
        // O pedido ou as vagas podem ter mudado em outro aparelho.
        await onAnswered();
      }
    });
  };
  const held = Math.max((request.seats ?? request.used) - request.used, 0);
  const drawn = [
    ...Array<string>(Math.min(request.used, 20)).fill('bg-teal-600 text-white'),
    ...Array<string>(Math.min(held, 10)).fill('border-2 border-dashed border-amber-500 text-amber-600'),
    ...Array<string>(Math.min(request.amount, 10)).fill('border-2 border-teal-600 bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300'),
  ];
  return (
    <li className="space-y-3 rounded-2xl border-2 border-teal-600 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-base font-extrabold text-slate-900">{request.name}</p>
          <p className="break-words text-[11px] text-slate-500">
            {request.requested_by && `Pedido por ${request.requested_by} em `}
            {new Date(request.created_at).toLocaleDateString('pt-BR')}
          </p>
        </div>
        <p className="shrink-0 text-right leading-none">
          <span className="text-3xl font-black text-teal-700 dark:text-teal-300">+{request.amount}</span>
          <span className="block text-[11px] font-semibold text-slate-500">{request.amount === 1 ? 'vaga' : 'vagas'}</span>
        </p>
      </div>
      <div aria-hidden="true" className="flex flex-wrap gap-1">
        {drawn.map((look, index) => (
          <span key={index} className={`flex h-6 w-6 items-center justify-center rounded-md ${look}`}>
            <User className="h-3.5 w-3.5" />
          </span>
        ))}
      </div>
      <p className="text-xs text-slate-500">
        Hoje: {request.used} em uso{request.seats === null ? ', dividindo as livres' : ` de ${request.seats} separadas`}.
        {available !== null && ` Livres na igreja: ${available}.`}
      </p>
      {request.note && <p className="whitespace-pre-line break-words rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">“{request.note}”</p>}
      {answers && (
        <>
          {unlimited && (
            <p className="text-xs font-bold text-slate-600">A igreja está sem limite de vagas: não há o que aprovar.</p>
          )}
          {!unlimited && max > 1 && <Stepper value={count} max={max} onChange={setPicked} />}
          {!unlimited && max === 0 && (
            <p className="text-xs font-bold text-amber-700">
              Não há vagas livres. Libere vagas de outro ministério na aba Vagas, ou recuse.
            </p>
          )}
          {!unlimited && (
            <button type="button" disabled={busy || max === 0} onClick={() => answer(true)} className={`${primary} w-full`}>
              {max === 0 ? 'Aprovar' : `Aprovar ${seatsText(count)}`}
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => answer(false)} className={`${danger} w-full`}>
            Recusar
          </button>
        </>
      )}
      <Failure message={error} />
    </li>
  );
};

export const ChurchSeatRequests: React.FC<{
  requests: api.SeatRequest[];
  available: number | null;
  /** VIEWER vê os pedidos, sem responder. */
  answers: boolean;
  unlimited: boolean;
  onAnswered: () => Promise<void>;
}> = ({ requests, available, answers, unlimited, onAnswered }) => (
  <div className="space-y-3">
    <h2 className="text-sm font-extrabold text-slate-900">Pedidos de mais vagas</h2>
    {!requests.length && <p className="text-sm text-slate-500">Nenhum pedido de vagas esperando.</p>}
    <ul className="space-y-3">
      {requests.map((request) => (
        <ChurchSeatRequest
          key={request.organization_id}
          request={request}
          available={available}
          answers={answers}
          unlimited={unlimited}
          onAnswered={onAnswered}
        />
      ))}
    </ul>
  </div>
);
