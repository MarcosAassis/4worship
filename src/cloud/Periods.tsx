import React, { useState } from 'react';
import { CalendarRange } from 'lucide-react';
import type { AvailabilityPeriod, User } from '../types';
import { formatDate } from '../services/dates';
import { rangeLabel, UnavailabilityEditor } from '../components/UnavailabilityEditor';
import { groupDates } from '../services/roster';

export const periodOpen = (period: AvailabilityPeriod, now = Date.now()) =>
  !period.closedAt && (!period.closesAt || Date.parse(period.closesAt) > now);

/** Mesma regra do banco: há período cobrindo a data e nenhum está aberto. */
export function dateLocked(periods: AvailabilityPeriod[], date: string): boolean {
  const covering = periods.filter((p) => date >= p.startsOn && date <= p.endsOn);
  return covering.length > 0 && covering.every((p) => !periodOpen(p));
}

interface PeriodsProps {
  periods: AvailabilityPeriod[];
  users: User[];
  me: User;
  canManage: boolean;
  today: string;
  onSaveMember: (user: User) => void | Promise<boolean>;
  onCreate: (period: Omit<AvailabilityPeriod, 'id' | 'closedAt'>) => Promise<boolean>;
  onClose: (id: string) => void;
  onReopen: (id: string) => void;
  onDelete: (id: string) => void;
}

const field = 'mt-1 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-normal text-slate-900';

function NewPeriod({ today, onCreate }: Pick<PeriodsProps, 'today' | 'onCreate'>) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [deadline, setDeadline] = useState('');

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white">
        Abrir período de restrições
      </button>
    );
  }
  return (
    <form
      className="space-y-2 rounded-xl border border-slate-200 p-3 text-xs font-bold text-slate-700"
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = await onCreate({
          title: title.trim(),
          startsOn,
          endsOn,
          closesAt: deadline ? new Date(deadline).toISOString() : undefined,
        });
        if (!ok) return;
        setOpen(false);
        setTitle('');
        setStartsOn('');
        setEndsOn('');
        setDeadline('');
      }}
    >
      <label className="block">
        Nome (opcional)
        <input value={title} maxLength={120} placeholder="Ex: Escalas de março" onChange={(e) => setTitle(e.target.value)} className={field} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block min-w-0">
          Cultos de
          <input type="date" required min={today} value={startsOn} onChange={(e) => setStartsOn(e.target.value)} className={field} />
        </label>
        <label className="block min-w-0">
          até
          <input type="date" required min={startsOn || today} value={endsOn} onChange={(e) => setEndsOn(e.target.value)} className={field} />
        </label>
      </div>
      <label className="block">
        Prazo para enviar (opcional)
        <input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} className={field} />
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} className="px-3 py-2 font-semibold text-slate-600">Voltar</button>
        <button className="rounded-lg bg-indigo-600 px-3 py-2 text-white">Abrir período</button>
      </div>
    </form>
  );
}

export function Periods(props: PeriodsProps) {
  const { periods, users, me, canManage, today, onSaveMember, onCreate, onClose, onReopen, onDelete } = props;
  const visible = periods.filter((p) => p.endsOn >= today);
  if (!canManage && visible.length === 0) return null;

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
      <div>
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
          <CalendarRange className="h-4 w-4 text-indigo-600" /> Período de restrições
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          {canManage
            ? 'Enquanto aberto, a equipe marca as datas em que não pode. Depois de fechado, só a liderança altera.'
            : 'Informe as datas em que você não pode servir enquanto o período estiver aberto.'}
        </p>
      </div>

      {visible.map((period) => {
        const open = periodOpen(period);
        const inPeriod = (date: string) => date >= period.startsOn && date <= period.endsOn;
        const answers = users
          .map((user) => ({ user, dates: user.blockedDates.filter(inPeriod).sort() }))
          .filter((a) => a.dates.length);
        return (
          <div key={period.id} data-testid="period" className="space-y-2 rounded-xl border border-slate-200 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-slate-900">{period.title || 'Restrições'}</p>
              <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${open ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                {open ? 'Aberto' : 'Fechado'}
              </span>
            </div>
            <p className="text-slate-600">
              Cultos de {formatDate(period.startsOn)} a {formatDate(period.endsOn)}
              {open && period.closesAt && (
                <> · enviar até {new Date(period.closesAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</>
              )}
            </p>

            {!canManage && open && (
              <UnavailabilityEditor
                user={me}
                onUpdate={onSaveMember}
                withReason
                today={today}
                min={period.startsOn > today ? period.startsOn : today}
                max={period.endsOn}
              />
            )}

            {canManage && (
              <>
                {answers.length === 0 ? (
                  <p className="text-slate-500">Ninguém informou datas neste período.</p>
                ) : (
                  <ul className="space-y-1 text-slate-600">
                    {answers.map(({ user, dates }) => (
                      <li key={user.id} className="break-words">
                        <strong>{user.name}:</strong>{' '}
                        {groupDates(dates, user.blockedReasons)
                          .map((r) => `${rangeLabel(r.start, r.end)}${r.reason ? ` (${r.reason})` : ''}`)
                          .join(', ')}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex gap-3">
                  <button onClick={() => (open ? onClose(period.id) : onReopen(period.id))} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-700">
                    {open ? 'Fechar período' : 'Reabrir'}
                  </button>
                  <button onClick={() => onDelete(period.id)} className="font-semibold text-rose-700 underline">
                    Excluir
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}

      {canManage && <NewPeriod today={today} onCreate={onCreate} />}
    </section>
  );
}
