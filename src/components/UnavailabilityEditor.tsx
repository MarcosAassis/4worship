import React, { useState } from 'react';
import { CalendarOff, Plus, Trash2 } from 'lucide-react';
import { User } from '../types';
import { datesBetween, groupDates, MAX_PERIOD_DAYS, type DateRange } from '../services/roster';
import { Sheet } from './Sheet';

export function localIsoDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatIsoDatePtBr(iso: string) {
  const [year, month, day] = iso.split('-');
  if (!year || !month || !day) return iso;
  return `${day}/${month}/${year}`;
}

export function rangeLabel(start: string, end: string) {
  if (start === end) return formatIsoDatePtBr(start);
  const first = formatIsoDatePtBr(start);
  return `${start.slice(0, 4) === end.slice(0, 4) ? first.slice(0, 5) : first} a ${formatIsoDatePtBr(end)}`;
}

/** `false` quando a gravação falhou. */
type Update = (user: User) => void | Promise<boolean>;

interface UnavailabilityEditorProps {
  user: User;
  onUpdate: Update;
  /** Na nuvem: campo de motivo, visível só para a liderança e a própria pessoa. */
  withReason?: boolean;
  /** Data dentro de um período de restrições já fechado. */
  isLocked?: (date: string) => boolean;
  min?: string;
  max?: string;
  today?: string;
}

const field =
  'mt-1 min-h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-normal text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20';

function NewUnavailability({
  user,
  onUpdate,
  withReason,
  isLocked,
  min,
  max,
  today,
  onClose,
}: UnavailabilityEditorProps & { min: string; onClose: () => void }) {
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [period, setPeriod] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const last = period ? end : start;
  const dates = start && last ? datesBetween(start, last) : [];
  const blocked = user.blockedDates ?? [];
  const fresh = dates.filter((d) => !blocked.includes(d));
  const repeated = dates.length - fresh.length;
  const error = !start || !last
    ? ''
    : last < start
      ? 'O término precisa ser no mesmo dia ou depois do início.'
      : dates.length > MAX_PERIOD_DAYS
        ? `Escolha no máximo ${MAX_PERIOD_DAYS} dias de cada vez.`
        : start < min || (max && last > max)
          ? `Escolha datas a partir de ${formatIsoDatePtBr(min)}${max ? ` até ${formatIsoDatePtBr(max)}` : ''}.`
          : dates.some((d) => isLocked?.(d))
            ? 'O período de restrições dessa data está fechado. Fale com a liderança.'
            : !fresh.length && !saving
              ? dates.length > 1 ? 'Essas datas já estão registradas.' : 'Essa data já está registrada.'
              : '';

  const save = async () => {
    if (!fresh.length || error || saving) return;
    setSaving(true);
    setFailed(false);
    const text = reason.trim();
    const ok = await onUpdate({
      ...user,
      blockedDates: [...blocked, ...fresh].sort(),
      ...(text && { blockedReasons: { ...user.blockedReasons, ...Object.fromEntries(fresh.map((d) => [d, text])) } }),
    });
    setSaving(false);
    if (ok === false) setFailed(true);
    else onClose();
  };

  const dateInput = (label: string, value: string, onChange: (value: string) => void, from: string) => (
    <label className="block min-w-0 text-xs font-bold text-slate-700">
      {label}
      <input type="date" min={from} max={max} value={value} onChange={(e) => onChange(e.target.value)} className={field} />
    </label>
  );

  return (
    <Sheet label="Nova indisponibilidade" title="Nova indisponibilidade" onClose={onClose} initialFocus="input">
      <form
        className="safe-area-pb min-h-0 space-y-3 overflow-y-auto p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <p className="text-[11px] text-slate-600">{user.name} não poderá servir nas datas escolhidas.</p>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-bold text-slate-900">
          <input type="checkbox" checked={period} onChange={(e) => setPeriod(e.target.checked)} className="h-4 w-4 accent-indigo-600" />
          Selecionar período
        </label>
        <div className={period ? 'grid grid-cols-2 gap-2' : ''}>
          {dateInput(period ? 'Início' : 'Data', start, setStart, min)}
          {period && dateInput('Término', end, setEnd, start || min)}
        </div>
        {withReason && (
          <div>
            <label className="block text-xs font-bold text-slate-700">
              Motivo (opcional)
              <textarea rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={field} />
            </label>
            <p className="mt-1 text-[11px] text-slate-500">
              Só a liderança e {user.name} veem o motivo. Os colegas veem apenas as datas.
            </p>
          </div>
        )}
        {error && <p role="alert" className="text-[11px] font-semibold text-amber-800">{error}</p>}
        {!error && repeated > 0 && (
          <p className="text-[11px] text-slate-600">
            {repeated === 1 ? '1 data já estava registrada' : `${repeated} datas já estavam registradas`}: só as novas serão salvas.
          </p>
        )}
        {failed && (
          <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] font-semibold text-rose-700">
            Não foi possível salvar. Nada foi gravado; confira a conexão e tente de novo.
          </p>
        )}
        <div className="flex gap-2 pb-2">
          <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!fresh.length || Boolean(error) || saving}
            className="min-h-11 flex-1 rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white disabled:opacity-50"
          >
            {saving ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

/** As datas em que a pessoa não pode, de hoje em diante, e o registro de novas. */
export const UnavailabilityEditor: React.FC<UnavailabilityEditorProps> = (props) => {
  const { user, onUpdate, isLocked, max, today = localIsoDate() } = props;
  const min = props.min && props.min > today ? props.min : today;
  const [adding, setAdding] = useState(false);
  const shown = (user.blockedDates ?? []).filter((d) => d >= min && (!max || d <= max));
  const ranges = groupDates(shown, user.blockedReasons, isLocked);

  const remove = (range: DateRange) => {
    const label = rangeLabel(range.start, range.end);
    if (range.dates.length > 1 && !confirm(`Remover o período de ${label}?`)) return;
    const reasons = { ...user.blockedReasons };
    range.dates.forEach((d) => delete reasons[d]);
    void onUpdate({
      ...user,
      blockedDates: user.blockedDates.filter((d) => !range.dates.includes(d)),
      blockedReasons: reasons,
    });
  };

  return (
    <div className="space-y-2">
      {ranges.length > 0 ? (
        <ul className="space-y-1.5">
          {ranges.map((range) => (
            <li
              key={range.start}
              data-testid="unavailable-range"
              className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 py-1 pl-2 pr-1 text-[11px] font-semibold text-amber-900"
            >
              <CalendarOff className="h-3.5 w-3.5 shrink-0 text-amber-700" />
              <span className="min-w-0 flex-1 break-words py-1">
                {rangeLabel(range.start, range.end)}
                {range.reason && <span className="font-normal"> · {range.reason}</span>}
              </span>
              {!range.locked && (
                <button
                  type="button"
                  onClick={() => remove(range)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-amber-700 hover:text-rose-700"
                  aria-label={`Remover indisponibilidade de ${rangeLabel(range.start, range.end)}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[11px] text-slate-500">Nenhuma data bloqueada daqui para a frente.</p>
      )}
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setAdding(true)}
        className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white hover:bg-indigo-700"
      >
        <Plus className="h-4 w-4" /> Nova indisponibilidade
      </button>
      {adding && <NewUnavailability {...props} today={today} min={min} onClose={() => setAdding(false)} />}
    </div>
  );
};
