// Panorama de escalas, só para líder e administrador: números grandes e uma linha por pessoa.
import React, { useState } from 'react';
import { CalendarCheck, Check, Clock, UserX, X } from 'lucide-react';
import { panorama, PEOPLE_ORDERS, PERIOD_OPTIONS, periodRange, sortPeople, type PeopleOrder, type Tally } from '../services/panorama';
import type { User, WorshipEvent } from '../types';
import { Avatar } from './Avatar';
import { ScheduleGrid } from './ScheduleGrid';

const METRICS = [
  { key: 'confirmed', label: 'Confirmados', said: 'Confirmou', icon: Check, bar: 'bg-emerald-500', tint: 'bg-emerald-50 text-emerald-800' },
  { key: 'declined', label: 'Recusados', said: 'Recusou', icon: X, bar: 'bg-rose-500', tint: 'bg-rose-50 text-rose-700' },
  { key: 'pending', label: 'Sem resposta', said: 'Sem resposta', icon: Clock, bar: 'bg-amber-400', tint: 'bg-amber-50 text-amber-800' },
  { key: 'missed', label: 'Faltas', said: 'Faltou', icon: UserX, bar: 'bg-violet-500', tint: 'bg-violet-50 text-violet-700' },
] as const;

const card = 'rounded-2xl border border-slate-200 bg-white p-4';
const short = (iso: string) => iso.split('-').reverse().join('/');
const percent = (value: number, total: number) => (total ? Math.round((value / total) * 100) : 0);

const Bar: React.FC<{ value: number; total: number; color: string; className?: string }> = ({ value, total, color, className = 'h-3' }) => (
  <span aria-hidden="true" className={`block overflow-hidden rounded-full bg-slate-100 ${className}`}>
    <span className={`block h-full rounded-full ${color}`} style={{ width: `${percent(value, total)}%` }} />
  </span>
);

/** Confirmou, recusou e sem resposta, lado a lado, na largura de quantas vezes foi escalado. */
const Split: React.FC<{ tally: Tally; most: number }> = ({ tally, most }) => (
  <span aria-hidden="true" className="block h-3 overflow-hidden rounded-full bg-slate-100">
    <span className="flex h-full" style={{ width: `${percent(tally.scheduled, most)}%` }}>
      {METRICS.slice(0, 3).map((metric) =>
        tally[metric.key] ? <span key={metric.key} className={metric.bar} style={{ flexGrow: tally[metric.key] }} /> : null,
      )}
    </span>
  </span>
);

export const PanoramaView: React.FC<{
  events: WorshipEvent[];
  /** Quem está na equipe hoje. */
  team: User[];
  today: string;
  onOpenEvent: (event: WorshipEvent, team?: boolean) => void;
  onNewEvent: () => void;
}> = ({ events, team, today, onOpenEvent, onNewEvent }) => {
  const [view, setView] = useState<'grid' | 'numbers'>('grid');
  const [months, setMonths] = useState(1);
  const [order, setOrder] = useState<PeopleOrder>('most');
  const range = periodRange(months, today);
  const data = panorama(events, team, range);
  const most = Math.max(1, ...data.people.map((p) => p.scheduled));

  const tabs = (
    <div className="flex gap-1 rounded-2xl bg-slate-100 p-1">
      {([['grid', 'Escalas'], ['numbers', 'Números']] as const).map(([id, label]) => (
        <button
          key={id}
          type="button"
          aria-pressed={view === id}
          onClick={() => setView(id)}
          className={`min-h-10 flex-1 rounded-xl text-sm font-bold ${view === id ? 'bg-indigo-600 text-white' : 'text-slate-700'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  if (view === 'grid') {
    return (
      <div className="mx-auto max-w-6xl space-y-3">
        {tabs}
        <ScheduleGrid events={events} team={team} today={today} onOpenEvent={onOpenEvent} onNewEvent={onNewEvent} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {tabs}
      <div role="group" aria-label="Período" className="grid grid-cols-5 gap-2">
        {PERIOD_OPTIONS.map((option) => (
          <button
            key={option.months}
            type="button"
            aria-pressed={months === option.months}
            onClick={() => setMonths(option.months)}
            className={`min-h-12 rounded-xl px-1 text-xs font-bold ${
              months === option.months ? 'bg-indigo-600 text-white' : 'border border-slate-200 bg-white text-slate-600'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="text-center text-xs text-slate-500">
        {months ? `De ${short(range.from)} a ${short(range.to)}.` : `De ${short(range.from)} em diante.`} Rascunhos não entram.
      </p>

      <section aria-label="Totais" className={`${card} flex items-center gap-4`}>
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700">
          <CalendarCheck className="h-8 w-8" />
        </span>
        <div>
          <p className="text-4xl font-black leading-none text-slate-900">{data.events}</p>
          <p className="text-sm font-bold text-slate-600">{data.events === 1 ? 'escala publicada' : 'escalas publicadas'}</p>
          <p className="text-xs text-slate-500">
            {data.totals.scheduled} {data.totals.scheduled === 1 ? 'vez alguém foi escalado' : 'vezes alguém foi escalado'}
          </p>
        </div>
      </section>

      <ul className="grid grid-cols-2 gap-3">
        {METRICS.map(({ key, label, icon: Icon, bar, tint }) => (
          <li key={key} className={`${card} space-y-2`}>
            <p className="flex items-center gap-2">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tint}`}>
                <Icon className="h-5 w-5" />
              </span>
              <span className="text-3xl font-black leading-none text-slate-900">{data.totals[key]}</span>
            </p>
            <p className="text-xs font-bold text-slate-600">{label}</p>
            <Bar value={data.totals[key]} total={data.totals.scheduled} color={bar} />
            <p className="text-[11px] text-slate-500">{percent(data.totals[key], data.totals.scheduled)}% das vezes</p>
          </li>
        ))}
      </ul>

      <section aria-label="Por pessoa" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-slate-900">Por pessoa</h2>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-600">
            Ordenar
            <select
              value={order}
              onChange={(e) => setOrder(e.target.value as PeopleOrder)}
              className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700"
            >
              {PEOPLE_ORDERS.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </label>
        </div>
        <ul className="space-y-2">
          {sortPeople(data.people, order).map((person) => (
            <li key={person.user.id} className={`${card} space-y-2`}>
              <div className="flex items-center gap-3">
                <Avatar user={person.user} className="h-11 w-11 rounded-xl bg-indigo-600 text-xs text-white" />
                <p className="min-w-0 flex-1 break-words text-sm font-extrabold text-slate-900">{person.user.name}</p>
                <p className="shrink-0 text-right leading-none">
                  <span className="text-2xl font-black text-slate-900">{person.scheduled}</span>
                  <span className="block text-[11px] font-semibold text-slate-500">{person.scheduled === 1 ? 'escala' : 'escalas'}</span>
                </p>
              </div>
              {person.scheduled ? (
                <>
                  <Split tally={person} most={most} />
                  <p className="flex flex-wrap gap-1.5">
                    {METRICS.map(({ key, said, icon: Icon, tint }) =>
                      person[key] ? (
                        <span key={key} className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold ${tint}`}>
                          <Icon className="h-3.5 w-3.5" />
                          {said}: {person[key]}
                        </span>
                      ) : null,
                    )}
                  </p>
                </>
              ) : (
                <p className="text-xs font-semibold text-slate-500">Não foi escalado neste período.</p>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};
