import { SummaryCard } from '../components/SummaryCard';
import React, { useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import type { Substitution, SubstitutionStatus, User, WorshipEvent } from '../types';
import { formatDate, hasStarted, todayIn } from '../services/dates';

export interface SubstitutionActions {
  respond: (item: Substitution, accept: boolean) => Promise<unknown>;
  decide: (item: Substitution, approve: boolean) => Promise<unknown>;
  /** Pedido sem pessoa indicada: a liderança escolhe quem entra. */
  assign: (item: Substitution, memberId: string) => Promise<unknown>;
  cancel: (item: Substitution) => Promise<unknown>;
}

const LABELS: Record<SubstitutionStatus, { text: string; style: string }> = {
  PENDING: { text: 'Aguardando o substituto aceitar', style: 'bg-amber-50 text-amber-800' },
  ACCEPTED: { text: 'Aceita, aguardando a liderança aprovar', style: 'bg-indigo-50 text-indigo-700' },
  APPROVED: { text: 'Aprovada', style: 'bg-emerald-50 text-emerald-700' },
  REJECTED: { text: 'Recusada pela liderança', style: 'bg-rose-50 text-rose-700' },
  DECLINED: { text: 'O substituto não pode', style: 'bg-rose-50 text-rose-700' },
  CANCELLED: { text: 'Cancelada', style: 'bg-slate-100 text-slate-600' },
};

export const isOpen = (item: Substitution) => item.status === 'PENDING' || item.status === 'ACCEPTED';

/** Em aberto primeiro; das encerradas, só as cinco mais recentes de cultos que ainda não passaram. */
export function relevantSubstitutions(list: Substitution[], events: WorshipEvent[], timeZone?: string) {
  const today = todayIn(timeZone);
  const upcoming = new Set(events.filter((e) => e.date >= today).map((e) => e.id));
  const recent = [...list].reverse().filter((s) => upcoming.has(s.eventId));
  return [...recent.filter(isOpen), ...recent.filter((s) => !isOpen(s)).slice(0, 5)];
}

interface ListProps extends SubstitutionActions {
  items: Substitution[];
  events: WorshipEvent[];
  users: User[];
  me: User;
  canManage: boolean;
  timeZone?: string;
}

export function SubstitutionList({ items, events, users, me, canManage, timeZone, respond, decide, assign, cancel }: ListProps) {
  const [busy, setBusy] = useState<string | null>(null);
  /** Quem a liderança marcou para entrar, por pedido. */
  const [picked, setPicked] = useState<Record<string, string>>({});
  const act = async (id: string, task: () => Promise<unknown>) => {
    setBusy(id);
    await task();
    setBusy(null);
  };
  const name = (id: string) => (id === me.id ? 'você' : users.find((u) => u.id === id)?.name ?? 'alguém que saiu');
  const primary = 'rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-40';
  const secondary = 'rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-40';

  return (
    <ul className="space-y-2">
      {items.map((item) => {
        const event = events.find((e) => e.id === item.eventId);
        const started = event ? hasStarted(event, timeZone) : true;
        const open = isOpen(item);
        const disabled = busy === item.id;
        return (
          <li key={item.id} data-testid="substitution" className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-slate-900">
                {event?.title} · {event && formatDate(event.date)}
              </p>
              <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${LABELS[item.status].style}`}>
                {item.status === 'PENDING' && !item.substituteId ? 'Aguardando a liderança' : LABELS[item.status].text}
              </span>
            </div>
            <p className="text-slate-600">
              {item.instrument}: sai <strong>{name(item.requesterId)}</strong>
              {item.substituteId && (
                <>
                  , entra <strong>{name(item.substituteId)}</strong>
                </>
              )}
            </p>
            {item.reason && <p className="break-words text-slate-600">Motivo: {item.reason}</p>}
            {open && started && <p className="text-slate-500">O culto já começou.</p>}
            {open && (
              <div className="flex flex-wrap gap-2">
                {item.substituteId === me.id && item.status === 'PENDING' && !started && (
                  <>
                    <button disabled={disabled} onClick={() => act(item.id, () => respond(item, true))} className={primary}>
                      Aceitar
                    </button>
                    <button disabled={disabled} onClick={() => act(item.id, () => respond(item, false))} className={secondary}>
                      Não posso
                    </button>
                  </>
                )}
                {canManage && item.status === 'PENDING' && !item.substituteId && (
                  <>
                    {!started && (
                      <div className="flex w-full gap-2">
                        <select
                          aria-label="Quem entra"
                          value={picked[item.id] ?? ''}
                          onChange={(e) => setPicked({ ...picked, [item.id]: e.target.value })}
                          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-2 text-slate-900"
                        >
                          <option value="">Quem entra…</option>
                          {users
                            .filter(
                              (u) =>
                                !u.removedAt &&
                                u.id !== item.requesterId &&
                                !event?.members.some((m) => m.userId === u.id && m.instrument === item.instrument),
                            )
                            .map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                                {u.instruments.length ? ` (${u.instruments.join(', ')})` : ''}
                              </option>
                            ))}
                        </select>
                        <button disabled={disabled || !picked[item.id]} onClick={() => act(item.id, () => assign(item, picked[item.id]))} className={primary}>
                          Trocar
                        </button>
                      </div>
                    )}
                    <button disabled={disabled} onClick={() => act(item.id, () => decide(item, false))} className={secondary}>
                      Recusar
                    </button>
                  </>
                )}
                {canManage && item.status === 'ACCEPTED' && (
                  <>
                    {!started && (
                      <button disabled={disabled} onClick={() => act(item.id, () => decide(item, true))} className={primary}>
                        Aprovar
                      </button>
                    )}
                    <button disabled={disabled} onClick={() => act(item.id, () => decide(item, false))} className={secondary}>
                      Recusar
                    </button>
                  </>
                )}
                {(item.requesterId === me.id || canManage) && (
                  <button disabled={disabled} onClick={() => act(item.id, () => cancel(item))} className="px-3 py-2 text-xs font-semibold text-slate-600 underline">
                    Cancelar pedido
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export const SubstitutionCard: React.FC<ListProps> = (props) =>
  props.items.length === 0 ? null : (
    <section className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs">
      <h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-slate-900">
        <ArrowLeftRight className="h-4 w-4 text-indigo-600" /> Substituições
      </h3>
      <SubstitutionList {...props} />
    </section>
  );

export const SubstitutionRequest: React.FC<{
  /** Uma por função da pessoa nesta escala. */
  options: { lineId: string; instrument: string }[];
  onSend: (lineId: string, reason: string) => Promise<boolean>;
}> = ({ options, onSend }) => {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [lineId, setLineId] = useState('');
  // A função escolhida pode ter saído (pedido enviado): volta para a primeira que resta.
  const option = options.find((o) => o.lineId === lineId) ?? options[0];

  if (!open) {
    return (
      <SummaryCard icon={ArrowLeftRight} title="Pedir substituição" onClick={() => setOpen(true)}>
        A liderança escolhe quem entra.
      </SummaryCard>
    );
  }
  return (
    <form
      className="space-y-2 rounded-xl border border-indigo-200 bg-white p-3 text-xs"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await onSend(option.lineId, reason.trim());
        setBusy(false);
        if (ok) {
          setOpen(false);
          setReason('');
        }
      }}
    >
      {options.length > 1 && (
        <label className="block font-bold text-slate-700">
          Para qual função
          <select
            value={option.lineId}
            onChange={(e) => setLineId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-slate-900"
          >
            {options.map((o) => (
              <option key={o.lineId} value={o.lineId}>
                {o.instrument}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="text-slate-600">A liderança recebe o pedido e escolhe quem entra.</p>
      <label className="block font-bold text-slate-700">
        Motivo (opcional; só a liderança e você veem)
        <textarea
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 font-normal text-slate-900"
        />
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} className="px-3 py-2 font-semibold text-slate-600">
          Voltar
        </button>
        <button disabled={busy} className="rounded-lg bg-indigo-600 px-3 py-2 font-bold text-white disabled:opacity-40">
          Solicitar substituição
        </button>
      </div>
    </form>
  );
};
