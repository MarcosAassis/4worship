// Visão da igreja: tela própria de quem responde por ela. Ministérios, vagas desenhadas e arrasto.
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Church as ChurchIcon,
  Drama,
  Eye,
  GripVertical,
  Inbox,
  KeyRound,
  LayoutGrid,
  Menu,
  Minus,
  Moon,
  Music2,
  PersonStanding,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sun,
  Undo2,
  User,
  Users,
  Video,
  X,
} from 'lucide-react';
import { Sheet } from '../components/Sheet';
import type { MinistryType } from '../types';
import {
  CODE_STAYS,
  ChurchAdminsList,
  CodeBox,
  CodeSuggestion,
  Failure,
  PLAN_NAMES,
  ROLES,
  Requests,
  danger,
  field,
  people,
  primary,
  seatsText,
  secondary,
  titled,
  useAction,
} from './Churches';
import * as api from './db';
import { MinistryView } from './MinistryView';
import { ChurchSeatRequests } from './SeatRequests';
import {
  POOL,
  allSeats,
  keepSeats,
  planMove,
  runChanges,
  toggleSeat,
  undoChanges,
  type SeatChange,
  type SeatSelection,
} from './churchSeats';

type Ministry = api.Church['organizations'][number];
type Tab = 'inicio' | 'pedidos' | 'codigo' | 'responsaveis' | 'mais';

const TYPE_ICONS: Record<MinistryType, React.ComponentType<{ className?: string }>> = {
  music: Music2,
  theater: Drama,
  media: Video,
  dance: PersonStanding,
  other: Users,
};

const card = 'rounded-2xl border border-slate-200 bg-white p-4';
const step =
  'flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-teal-600 text-teal-700 dark:text-teal-300 disabled:border-slate-200 disabled:text-slate-400 dark:disabled:border-slate-700 dark:disabled:text-slate-600';

const sharedSpare = (ministry: Ministry) =>
  ministry.seats == null ? 0 : Math.max(ministry.seats - (ministry.used ?? 0), 0);

/** Uma cadeira desenhada: ocupada, separada para o ministério ou livre. */
const SEAT = {
  used: 'bg-teal-600 text-white',
  held: 'border-2 border-dashed border-amber-500 text-amber-600 dark:text-amber-300',
  free: 'border-2 border-slate-300 text-slate-400 dark:border-slate-600',
};
const MAX_DRAWN = 30;

const Seats: React.FC<{ used: number; held?: number; free?: number }> = ({ used, held = 0, free = 0 }) => {
  const all = [
    ...Array<keyof typeof SEAT>(used).fill('used'),
    ...Array<keyof typeof SEAT>(held).fill('held'),
    ...Array<keyof typeof SEAT>(free).fill('free'),
  ];
  if (!all.length) return null;
  return (
    <div aria-hidden="true" className="flex flex-wrap items-center gap-1">
      {all.slice(0, MAX_DRAWN).map((kind, index) => (
        <span key={index} className={`flex h-6 w-6 items-center justify-center rounded-md ${SEAT[kind]}`}>
          <User className="h-3.5 w-3.5" />
        </span>
      ))}
      {all.length > MAX_DRAWN && <span className="pl-1 text-xs font-bold text-slate-600">+{all.length - MAX_DRAWN}</span>}
    </div>
  );
};

/** Vagas à mostra antes do "+N". Nas livres é uma linha só: a faixa fica presa no topo. */
const COLLAPSED = 15;
const POOL_COLLAPSED = 6;

type SeatDrag = ReturnType<typeof useSeatDrag>['handle'];

/** Vagas que se pode marcar (vazias ou livres), seguidas das que estão em uso, que não saem. */
const PickSeats: React.FC<{
  from: string;
  /** Nome do lado, para leitores de tela. */
  name: string;
  count: number;
  used?: number;
  picked: number[];
  busy: boolean;
  expanded: boolean;
  onExpand: () => void;
  onToggle: (index: number) => void;
  handle: SeatDrag;
}> = ({ from, name, count, used = 0, picked, busy, expanded, onExpand, onToggle, handle }) => {
  const total = count + used;
  if (!total) return null;
  const limit = from === POOL ? POOL_COLLAPSED : COLLAPSED;
  const shown = expanded || total <= limit + 1 ? total : limit;
  const cell = 'flex h-10 w-10 items-center justify-center';
  const box = 'flex h-8 w-8 items-center justify-center rounded-lg';
  return (
    <div className="flex flex-wrap items-center gap-0.5">
      {Array.from({ length: Math.min(shown, count) }, (_, index) => {
        const on = picked.includes(index);
        // Só a marcada prende o toque (para arrastar): nas outras a tela rola normal.
        const drag = on ? handle(from, () => onToggle(index)) : { onClick: () => onToggle(index) };
        return (
          <button
            key={index}
            type="button"
            aria-pressed={on}
            aria-label={`Vaga ${index + 1} de ${name}`}
            disabled={busy}
            {...drag}
            className={`${cell} select-none ${on ? 'cursor-grab' : ''}`}
          >
            <span
              className={`${box} ${on ? 'bg-indigo-600 text-white ring-2 ring-indigo-300' : SEAT[from === POOL ? 'free' : 'held']}`}
            >
              {on ? <Check className="h-4 w-4" /> : <User className="h-4 w-4" />}
            </span>
          </button>
        );
      })}
      {Array.from({ length: Math.max(shown - count, 0) }, (_, index) => (
        <span key={`used-${index}`} aria-hidden="true" className={cell}>
          <span className={`${box} ${SEAT.used}`}>
            <User className="h-4 w-4" />
          </span>
        </span>
      ))}
      {total > limit + 1 && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={onExpand}
          className="min-h-10 min-w-10 rounded-lg px-2 text-xs font-extrabold text-teal-700 underline dark:text-teal-300"
        >
          {expanded ? 'Mostrar menos' : `+${total - shown}`}
        </button>
      )}
    </div>
  );
};

/** Toque fora de botão ou campo: vale como toque no cartão inteiro. */
const onBlank = (e: React.MouseEvent) =>
  !(e.target as HTMLElement).closest('button, a, input, select, label, form, summary');

/** Medidor em anel: o total da igreja repartido em em uso, separadas e livres. */
const Gauge: React.FC<{ church: api.Church }> = ({ church }) => {
  const capacity = church.capacity ?? null;
  const used = church.used ?? church.total_people;
  const held = church.organizations.reduce((sum, m) => sum + sharedSpare(m), 0);
  const free = capacity === null ? null : (church.available ?? 0);
  const total = capacity === null ? 0 : Math.max(capacity, used + held);
  const radius = 52;
  const length = 2 * Math.PI * radius;
  const arc = (value: number, before: number, color: string) =>
    total > 0 && value > 0 ? (
      <circle
        cx="64"
        cy="64"
        r={radius}
        fill="none"
        strokeWidth="18"
        className={color}
        strokeDasharray={`${(value / total) * length} ${length}`}
        strokeDashoffset={-(before / total) * length}
      />
    ) : null;
  const legend = [
    { kind: 'used' as const, label: 'em uso', value: used },
    { kind: 'held' as const, label: held === 1 ? 'separada e vazia' : 'separadas e vazias', value: held },
    { kind: 'free' as const, label: free === null ? 'livres: sem limite' : free === 1 ? 'livre' : 'livres', value: free },
  ];
  return (
    <div className="flex items-center gap-4">
      <div className="relative h-32 w-32 shrink-0">
        <svg viewBox="0 0 128 128" className="h-32 w-32 -rotate-90" aria-hidden="true">
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            strokeWidth="18"
            className={capacity === null ? 'stroke-teal-600' : 'stroke-slate-200 dark:stroke-slate-700'}
          />
          {arc(used, 0, 'stroke-teal-600')}
          {arc(held, used, 'stroke-amber-400')}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-black leading-none text-slate-900">{capacity === null ? used : capacity}</span>
          <span className="text-[11px] font-semibold text-slate-500">{capacity === null ? 'em uso' : 'vagas'}</span>
        </div>
      </div>
      <ul className="min-w-0 space-y-2">
        {legend.map((item) => (
          <li key={item.kind} className="flex items-center gap-2 text-xs text-slate-600">
            <span aria-hidden="true" className={`h-4 w-4 shrink-0 rounded ${SEAT[item.kind]}`} />
            <span>
              <strong className="text-base font-black text-slate-900">{item.value ?? '∞'}</strong> {item.label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

interface Drag {
  from: string;
  x: number;
  y: number;
  over: string | null;
}

/** Arrasto com pointer events (mouse e toque). Só a alça prende o toque: o resto da tela rola normal. */
function useSeatDrag(onDrop: (from: string, to: string) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const origin = useRef<{ from: string; x: number; y: number; moved: boolean } | null>(null);
  const point = useRef({ x: 0, y: 0 });
  const dragged = useRef(false);

  const target = (from: string) => {
    const zone = document.elementFromPoint(point.current.x, point.current.y)?.closest('[data-drop]');
    const id = zone?.getAttribute('data-drop') ?? null;
    return id === from ? null : id;
  };

  // Perto das bordas, a página rola sozinha.
  useEffect(() => {
    if (!drag) return;
    let frame = requestAnimationFrame(function tick() {
      const { y } = point.current;
      const dy = y < 90 ? -9 : y > window.innerHeight - 130 ? 9 : 0;
      if (dy) {
        window.scrollBy(0, dy);
        setDrag((now) => now && { ...now, over: target(now.from) });
      }
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [Boolean(drag)]);

  const stop = () => {
    origin.current = null;
    setDrag(null);
  };

  const handle = (from: string, onTap: () => void) => ({
    style: { touchAction: 'none' } as React.CSSProperties,
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      dragged.current = false;
      origin.current = { from, x: e.clientX, y: e.clientY, moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const start = origin.current;
      if (!start) return;
      if (!start.moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8) return;
      start.moved = true;
      dragged.current = true;
      point.current = { x: e.clientX, y: e.clientY };
      setDrag({ from: start.from, x: e.clientX, y: e.clientY, over: target(start.from) });
    },
    onPointerUp: (e: React.PointerEvent) => {
      const start = origin.current;
      stop();
      if (!start?.moved) return;
      point.current = { x: e.clientX, y: e.clientY };
      const to = target(start.from);
      if (to) onDrop(start.from, to);
    },
    onPointerCancel: stop,
    // Toque sem arrastar (e teclado): abre a janela de mover.
    onClick: () => {
      if (!dragged.current) onTap();
      dragged.current = false;
    },
  });

  return { drag, handle };
}

const DragHandle: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }> = ({ label, ...props }) => (
  <button
    type="button"
    {...props}
    className="flex min-h-12 cursor-grab select-none items-center gap-1.5 rounded-xl border-2 border-teal-600 bg-teal-50 px-3 text-xs font-extrabold text-teal-800 active:cursor-grabbing dark:bg-teal-500/15 dark:text-teal-200"
  >
    <GripVertical aria-hidden="true" className="h-4 w-4" />
    {label}
  </button>
);

/** Quantas vagas e para onde. */
const MoveSheet: React.FC<{
  church: api.Church;
  from: string;
  initialTo: string;
  initialCount?: number;
  busy: boolean;
  error: string | null;
  onMove: (to: string, count: number) => void;
  onClose: () => void;
}> = ({ church, from, initialTo, initialCount = 1, busy, error, onMove, onClose }) => {
  const [to, setTo] = useState(initialTo);
  const [count, setCount] = useState(initialCount);
  const source = church.organizations.find((m) => m.id === from);
  const max = source ? sharedSpare(source) : (church.available ?? 100000);
  const name = (id: string) => (id === POOL ? 'Vagas livres' : church.organizations.find((m) => m.id === id)?.name);
  const target = church.organizations.find((m) => m.id === to);
  return (
    <Sheet label="Mover vagas" title="Mover vagas" onClose={onClose}>
      <div className="safe-area-pb min-h-0 space-y-4 overflow-y-auto p-4">
        <p className="break-words text-sm text-slate-600">
          De <strong className="text-slate-900">{name(from)}</strong>
        </p>
        <label className="block text-xs font-bold text-slate-700">
          Para
          <select value={to} onChange={(e) => setTo(e.target.value)} className={`${field} min-h-12`}>
            <option value="">Escolha o destino</option>
            {from !== POOL && <option value={POOL}>Vagas livres</option>}
            {church.organizations.filter((m) => m.id !== from).map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </label>
        <div className="flex items-center justify-center gap-5">
          <button type="button" aria-label="Uma vaga a menos" disabled={count <= 1} onClick={() => setCount(count - 1)} className={step}>
            <Minus className="h-5 w-5" />
          </button>
          <p role="status" className="w-16 text-center text-4xl font-black text-slate-900">{count}</p>
          <button type="button" aria-label="Uma vaga a mais" disabled={count >= max} onClick={() => setCount(count + 1)} className={step}>
            <Plus className="h-5 w-5" />
          </button>
        </div>
        {target && target.seats == null && (
          <p className="break-words text-xs text-slate-500">
            {target.name} passa a ter um número fixo de vagas e deixa de usar as livres sozinho.
          </p>
        )}
        <Failure message={error} />
        <button type="button" disabled={busy || !to || count > max} onClick={() => onMove(to, count)} className={`${primary} w-full`}>
          {busy ? 'Movendo…' : `Mover ${seatsText(count)}`}
        </button>
        <button type="button" disabled={busy} onClick={onClose} className={`${secondary} w-full`}>
          Cancelar
        </button>
      </div>
    </Sheet>
  );
};

const MinistryCard: React.FC<{
  church: api.Church;
  ministry: Ministry;
  type?: MinistryType;
  busy: boolean;
  drag: Drag | null;
  handleProps: React.ButtonHTMLAttributes<HTMLButtonElement>;
  onStep: (from: string, to: string) => void;
  /** Vagas vazias deste ministério já marcadas. */
  picked: number[];
  onToggle: (index: number) => void;
  onPickAll: () => void;
  handle: SeatDrag;
  /** Há vagas de outro lado marcadas: quantas, e o que fazer ao tocar aqui. */
  receive?: { count: number; run: () => void };
  onSet: (value: number | null) => void;
  onUnlink: () => void;
  /** Só para quem pode ver o ministério por dentro. */
  onView?: () => void;
}> = ({ church, ministry, type, busy, drag, handleProps, onStep, picked, onToggle, onPickAll, handle, receive, onSet, onUnlink, onView }) => {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const seats = church.capacity !== undefined;
  const distributes = seats && church.role !== 'VIEWER';
  const fixed = ministry.seats ?? null;
  const used = ministry.used ?? ministry.people;
  const spare = sharedSpare(ministry);
  const elsewhere = ministry.used === undefined ? 0 : Math.max(ministry.people - ministry.used, 0);
  const Icon = type ? TYPE_ICONS[type] : Users;
  const over = drag?.over === ministry.id;

  return (
    <li
      data-drop={distributes ? ministry.id : undefined}
      onClick={receive && !busy ? (e) => onBlank(e) && receive.run() : undefined}
      className={`${card} space-y-3 ${over ? 'ring-4 ring-teal-500' : ''} ${receive ? 'cursor-pointer' : ''} ${
        receive || (drag && !over && drag.from !== ministry.id) ? 'border-dashed !border-teal-500' : ''
      }`}
    >
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
          <Icon className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-base font-extrabold leading-tight text-slate-900">{ministry.name}</h3>
          <p className="text-xs text-slate-500">{people(ministry.people)}</p>
        </div>
        {seats && (
          <p className="shrink-0 text-right leading-none">
            <span className="text-3xl font-black text-slate-900">{fixed === null ? used : fixed}</span>
            <span className="block text-[11px] font-semibold text-slate-500">
              {(fixed === null ? used : fixed) === 1 ? 'vaga' : 'vagas'}
            </span>
          </p>
        )}
      </div>

      {receive && (
        <div className="space-y-1">
          <button type="button" disabled={busy} onClick={receive.run} className={`${primary} w-full`}>
            Mover {seatsText(receive.count)} para cá
          </button>
          {fixed === null && <p className="text-[11px] text-slate-500">Passa a ter um número fixo de vagas.</p>}
        </div>
      )}

      {distributes ? (
        <>
          <PickSeats
            from={ministry.id}
            name={ministry.name}
            count={spare}
            used={used}
            picked={picked}
            busy={busy}
            expanded={expanded}
            onExpand={() => setExpanded(!expanded)}
            onToggle={onToggle}
            handle={handle}
          />
          {spare > 1 && picked.length < spare && (
            <button type="button" disabled={busy} onClick={onPickAll} className="min-h-10 text-xs font-bold text-teal-700 underline dark:text-teal-300">
              Selecionar as {spare} vazias
            </button>
          )}
        </>
      ) : (
        <Seats used={seats ? used : ministry.people} held={spare} />
      )}

      {onView && (
        <button type="button" onClick={onView} className={`${secondary} w-full`}>
          <Eye className="h-4 w-4" /> Ver ministério
        </button>
      )}

      {seats && (
        <p className="text-xs text-slate-500">
          {fixed === null
            ? 'Usa as vagas livres da igreja.'
            : used > fixed
              ? `${used} em uso, acima das ${fixed} separadas.`
              : `${used} em uso, ${spare} ${spare === 1 ? 'vazia' : 'vazias'}.`}
          {elsewhere > 0 && ` +${elsewhere} já contada${elsewhere === 1 ? '' : 's'} em outro ministério.`}
        </p>
      )}

      {distributes && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={`Tirar uma vaga de ${ministry.name}`}
              disabled={busy || spare === 0}
              onClick={() => onStep(ministry.id, POOL)}
              className={step}
            >
              <Minus className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label={`Dar uma vaga para ${ministry.name}`}
              disabled={busy || church.available === 0}
              onClick={() => onStep(POOL, ministry.id)}
              className={step}
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
          {spare > 0 && <DragHandle label="Arrastar vaga" aria-label={`Mover vaga de ${ministry.name}`} {...handleProps} />}
        </div>
      )}

      {(distributes || church.role === 'ADMIN') && (
        <>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => {
              setValue(fixed === null ? '' : String(fixed));
              setInvalid(false);
              setOpen(!open);
            }}
            className="flex min-h-11 w-full items-center justify-center gap-1 text-xs font-bold text-slate-600"
          >
            Mais opções <ChevronDown className={`h-4 w-4 ${open ? 'rotate-180' : ''}`} />
          </button>
          {open && (
            <div className="space-y-3 border-t border-slate-200 pt-3">
              {distributes && (
                <form
                  className="space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const typed = value.trim();
                    setInvalid(!/^\d{1,6}$/.test(typed));
                    if (/^\d{1,6}$/.test(typed)) onSet(Number(typed));
                  }}
                >
                  <label className="block text-xs font-bold text-slate-700">
                    Número exato de vagas
                    <input type="number" inputMode="numeric" min={0} value={value} onChange={(e) => setValue(e.target.value)} className={field} />
                  </label>
                  <Failure message={invalid ? 'Informe um número de vagas, de zero para cima.' : null} />
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" disabled={busy} className={primary}>Salvar</button>
                    {fixed !== null && (
                      <button type="button" disabled={busy} onClick={() => onSet(null)} className={secondary}>
                        Usar as vagas livres
                      </button>
                    )}
                  </div>
                </form>
              )}
              {church.role === 'ADMIN' && (
                <button type="button" disabled={busy} aria-label={`Desligar ${ministry.name}`} onClick={onUnlink} className={`${danger} w-full`}>
                  Desligar da igreja
                </button>
              )}
            </div>
          )}
        </>
      )}
    </li>
  );
};

export interface ChurchDashboardProps {
  churches: api.Church[];
  /** Igreja aberta ao entrar (a do convite aceito). */
  initialId?: string;
  /** Ícone de cada ministério de que a conta participa. */
  types: Record<string, MinistryType>;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onChanged: () => Promise<unknown> | void;
  /** Volta para o ministério. Sem ela, a conta só tem a visão da igreja. */
  onBack?: { label: string; run: () => void };
  onMinistry?: () => void;
  onInvite: () => void;
  onLogout: () => void;
  onDeleteAccount: () => void;
}

export const ChurchDashboard: React.FC<ChurchDashboardProps> = (props) => {
  const [selected, setSelected] = useState(props.initialId ?? props.churches[0].id);
  const church = props.churches.find((c) => c.id === selected) ?? props.churches[0];
  // Com chaves: no Chrome novo o scrollTo devolve uma Promise, e o efeito não pode devolvê-la.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return <ChurchView key={church.id} {...props} church={church} onSelect={setSelected} />;
};

const ChurchView: React.FC<ChurchDashboardProps & { church: api.Church; onSelect: (id: string) => void }> = ({
  church,
  churches,
  onSelect,
  types,
  theme,
  onToggleTheme,
  onChanged,
  onBack,
  onMinistry,
  onInvite,
  onLogout,
  onDeleteAccount,
}) => {
  const [tab, setTab] = useState<Tab>('inicio');
  const [requests, setRequests] = useState(0);
  /** Pedidos de mais vagas. null: banco sem a migração 002700 (ou ainda carregando). */
  const [seatAsks, setSeatAsks] = useState<api.SeatRequest[] | null>(null);
  const loadSeatAsks = () =>
    api.seatRequests(church.id).then(
      (list) => setSeatAsks(list === undefined ? null : (list ?? [])),
      // Sem resposta: fica o que já estava.
      () => {},
    );
  const [code, setCode] = useState(church.code);
  const [unlinked, setUnlinked] = useState(false);
  const [move, setMove] = useState<{ from: string; to: string; count?: number } | null>(null);
  const [selection, setSelection] = useState<SeatSelection | null>(null);
  const [allFree, setAllFree] = useState(false);
  /** Última mudança de vagas, para desfazer. */
  const [done, setDone] = useState<{ message: string; changes: SeatChange[] } | null>(null);
  const seatAction = useAction();
  const other = useAction();
  const { drag, handle } = useSeatDrag((from, to) => {
    seatAction.setError(null);
    // Com vagas marcadas, o arraste leva todas; sem marcar, a janela pergunta quantas.
    if (selected?.from === from) moveSeats(from, to, selected.picked.length);
    else setMove({ from, to });
  });

  const seats = church.capacity !== undefined;
  const admin = church.role === 'ADMIN';
  /** Ministério aberto para leitura. */
  const [viewing, setViewing] = useState<string | null>(null);
  /** O banco recebeu a migração 002600. */
  const [canView, setCanView] = useState(false);
  const reads = church.role !== 'VIEWER';
  const first = church.organizations[0]?.id;
  useEffect(() => {
    setCanView(false);
    if (reads && first) void api.hasMinistryView(first).then(setCanView, () => {});
  }, [reads, first]);
  const scroll = useRef(0);
  const viewed = canView && reads ? church.organizations.find((m) => m.id === viewing) : undefined;
  useEffect(() => {
    if (!viewing) window.scrollTo(0, scroll.current);
  }, [viewing]);
  const distributes = seats && church.role !== 'VIEWER';
  // Quem virou visualizador não continua vendo o código que já estava na tela.
  const shownCode = church.role === 'VIEWER' ? null : code;
  useEffect(() => {
    setCode(church.code);
    setUnlinked(false);
  }, [church.code]);

  const selected = distributes
    ? keepSeats(selection, (from) => {
        if (from === POOL) return church.available ?? 0;
        const ministry = church.organizations.find((m) => m.id === from);
        return ministry ? sharedSpare(ministry) : 0;
      })
    : null;
  const pickedIn = (from: string) => (selected?.from === from ? selected.picked : []);
  const toggle = (from: string, index: number) => setSelection(toggleSeat(selected, from, index));
  const openMove = (from: string) => () => {
    seatAction.setError(null);
    setMove({ from, to: '', count: pickedIn(from).length || 1 });
  };
  useEffect(() => {
    if (!selected) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !move && setSelection(null);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [Boolean(selected), Boolean(move)]);

  const fresh = async () => {
    const found = (await api.myChurches())?.find((c) => c.id === church.id);
    if (!found) throw { message: 'not_allowed' };
    return found;
  };

  /** Uma mudança de vagas por vez; a tela é relida mesmo quando falha. */
  const applySeats = (work: (now: api.Church) => SeatChange[], message: string | null) =>
    seatAction.run(async () => {
      setDone(null);
      try {
        const changes = work(await fresh());
        await runChanges(changes, api.setMinistrySeats);
        setMove(null);
        setSelection(null);
        if (message) setDone({ message, changes });
      } finally {
        await onChanged();
      }
    });

  const nameOf = (id: string) => church.organizations.find((m) => m.id === id)?.name ?? '';
  const moveSeats = (from: string, to: string, count: number) =>
    void applySeats(
      (now) => planMove(now, from, to, count),
      to === POOL
        ? `${seatsText(count)} de ${nameOf(from)} para as livres.`
        : `${seatsText(count)} para ${nameOf(to)}.`,
    );

  const undo = () => {
    const last = done;
    if (!last) return;
    void applySeats((now) => undoChanges(now, last.changes), null);
  };

  const newCode = () => {
    if (!confirm('O código atual deixa de funcionar. Gerar um novo?')) return;
    void other.run(async () => {
      setCode(await api.resetChurchCode(church.id));
      setUnlinked(false);
      await onChanged();
    });
  };

  const unlink = (ministry: Ministry) => {
    if (!confirm(`Desligar ${ministry.name} da igreja? Ele volta a ser independente. Nada é apagado.\n\n${CODE_STAYS}`)) return;
    void other.run(async () => {
      await api.leaveChurch(ministry.id);
      setUnlinked(true);
      setDone(null);
      await onChanged();
    });
  };

  useEffect(() => {
    if (seats) void loadSeatAsks();
  }, [church.id, seats, tab === 'pedidos']);
  // Sem limite, não há o que aprovar: nada de contador nem aviso.
  const asking = church.capacity === null ? 0 : (seatAsks?.length ?? 0);
  const joins = admin ? requests : 0;

  const tabs: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { id: 'inicio', label: seats ? 'Vagas' : 'Ministérios', icon: LayoutGrid },
    ...(seats && (admin || seatAsks) ? [{ id: 'pedidos' as const, label: 'Pedidos', icon: Inbox, badge: joins + asking }] : []),
    ...(shownCode ? [{ id: 'codigo' as const, label: 'Código', icon: KeyRound }] : []),
    { id: 'responsaveis', label: 'Responsáveis', icon: ShieldCheck },
    { id: 'mais', label: 'Mais', icon: Menu },
  ];
  // A aba pode sumir quando o papel muda.
  const current = tabs.some((t) => t.id === tab) ? tab : 'inicio';

  const tabButton = ({ id, label, icon: Icon, badge }: (typeof tabs)[number], bottom: boolean) => (
    <button
      key={id}
      type="button"
      aria-current={current === id ? 'page' : undefined}
      onClick={() => {
        setTab(id);
        setSelection(null);
      }}
      className={`relative flex min-h-12 items-center justify-center gap-1 font-bold ${
        bottom ? 'min-w-0 flex-1 flex-col text-[10px]' : 'rounded-xl px-4 text-sm'
      } ${current === id ? 'text-teal-700 dark:text-teal-300' : 'text-slate-500'} ${
        !bottom && current === id ? 'bg-teal-50 dark:bg-teal-500/15' : ''
      }`}
    >
      <Icon className="h-5 w-5" />
      {label}
      {Boolean(badge) && (
        <span
          aria-label={`${badge} esperando`}
          className="absolute right-1 top-0.5 min-w-5 rounded-full bg-rose-600 px-1 text-[11px] leading-5 text-white"
        >
          {badge}
        </span>
      )}
    </button>
  );

  const capacity = church.capacity;
  const usedTotal = church.used ?? church.total_people;
  const free = church.available ?? null;

  if (viewed) {
    // Ao voltar, consulta a igreja de novo: o ministério pode ter saído dela enquanto estava aberto.
    const back = () => {
      setViewing(null);
      void onChanged();
    };
    return <MinistryView ministry={viewed} type={types[viewed.id]} onBack={back} />;
  }

  return (
    <div className="min-h-screen bg-[#f6f5f2] pb-28 text-slate-900 md:pb-10">
      <header className="bg-gradient-to-br from-teal-700 to-emerald-900 px-4 pb-4 pt-[calc(0.75rem+env(safe-area-inset-top))] text-white">
        <div className="mx-auto max-w-5xl space-y-3">
          <div className="flex items-center justify-between gap-2">
            {onBack ? (
              <button
                type="button"
                onClick={onBack.run}
                className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl bg-white/15 px-3 text-xs font-bold"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" />
                <span className="truncate">{onBack.label}</span>
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15">
              <ChurchIcon className="h-8 w-8" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-teal-100">Visão da igreja</p>
              <h1 className="break-words text-xl font-black leading-tight">{church.name}</h1>
              <p className="text-xs text-teal-100">Você é {ROLES[church.role].toLowerCase()}</p>
            </div>
          </div>
          {churches.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {churches.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={c.id === church.id}
                  onClick={() => onSelect(c.id)}
                  className={`min-h-11 rounded-full px-4 text-xs font-bold ${c.id === church.id ? 'bg-amber-300 text-teal-950' : 'bg-white/15'}`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-4 py-4">
        <nav aria-label="Seções da igreja" className="hidden gap-2 md:flex">
          {tabs.map((t) => tabButton(t, false))}
        </nav>

        <Failure message={other.error} />
        {admin && unlinked && <CodeSuggestion onNewCode={newCode} />}

        {current === 'inicio' && (
          <>
            {admin && requests > 0 && (
              <button
                type="button"
                onClick={() => setTab('pedidos')}
                className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 text-left text-sm font-bold text-amber-800"
              >
                <Inbox className="h-5 w-5 shrink-0" />
                {requests === 1 ? '1 pedido para entrar' : `${requests} pedidos para entrar`}. Toque para responder.
              </button>
            )}

            {asking > 0 && (
              <button
                type="button"
                onClick={() => setTab('pedidos')}
                className="flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 border-teal-600 bg-white px-4 text-left text-sm font-bold text-slate-900"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white">
                  <Plus className="h-5 w-5" />
                </span>
                {asking === 1 ? `${seatAsks![0].name} pede mais vagas` : `${asking} ministérios pedem mais vagas`}
              </button>
            )}

            <section className={`${card} space-y-3`} aria-label="Total de vagas">
              {seats ? (
                <>
                  <Gauge church={church} />
                  <p className="text-xs font-bold text-slate-700">
                    {church.exempt ? 'Igreja isenta' : church.plan && `Plano ${PLAN_NAMES[church.plan]}`}
                    {' · '}
                    {people(church.total_people)}
                  </p>
                  {capacity != null && usedTotal > capacity && (
                    <p className="text-xs font-bold text-amber-700">Acima da capacidade: ninguém sai, mas não entra gente nova.</p>
                  )}
                  <details className="text-xs text-slate-500">
                    <summary className="flex min-h-11 cursor-pointer items-center font-bold text-teal-700 dark:text-teal-300">
                      Como as vagas são contadas
                    </summary>
                    <p>Quem tem conta usa uma vaga só, contada no ministério em que entrou primeiro.</p>
                    {church.enforced === false && <p>Os limites ainda não estão valendo.</p>}
                  </details>
                </>
              ) : (
                <>
                  <p className="text-3xl font-black text-slate-900">{people(church.total_people)}</p>
                  <p className="text-xs text-slate-500">Quem tem conta e participa de mais de um ministério conta uma vez.</p>
                </>
              )}
            </section>

            {seats && capacity !== undefined && (
              <section
                data-drop={distributes ? POOL : undefined}
                aria-label="Vagas livres"
                onClick={selected && selected.from !== POOL ? (e) => onBlank(e) && moveSeats(selected.from, POOL, selected.picked.length) : undefined}
                // Com todas à mostra, deixa de ficar presa no topo para não cobrir a tela.
                className={`${allFree ? '' : 'sticky top-2 z-20'} space-y-2 rounded-2xl border-2 border-teal-600 bg-white p-3 shadow-lg ${
                  drag?.over === POOL ? 'ring-4 ring-teal-500' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-extrabold text-slate-900">
                    Vagas livres: <span className="text-2xl font-black">{free ?? '∞'}</span>
                  </p>
                  {distributes && free !== 0 && church.organizations.length > 0 && (
                    <DragHandle
                      label={pickedIn(POOL).length > 1 ? `Arrastar ${pickedIn(POOL).length}` : 'Arrastar vaga'}
                      aria-label="Mover vaga livre"
                      {...handle(POOL, openMove(POOL))}
                    />
                  )}
                </div>
                {selected && selected.from !== POOL && (
                  <button
                    type="button"
                    disabled={seatAction.busy}
                    onClick={() => moveSeats(selected.from, POOL, selected.picked.length)}
                    className={`${primary} w-full`}
                  >
                    Devolver {seatsText(selected.picked.length)} para as livres
                  </button>
                )}
                {free !== null && free > 0 && !distributes && (
                  <div className="max-h-14 overflow-hidden">
                    <Seats used={0} free={free} />
                  </div>
                )}
                {distributes && free !== null && free > 0 && (
                  <>
                    <PickSeats
                      from={POOL}
                      name="vagas livres"
                      count={free}
                      picked={pickedIn(POOL)}
                      busy={seatAction.busy || other.busy}
                      expanded={allFree}
                      onExpand={() => setAllFree(!allFree)}
                      onToggle={(index) => toggle(POOL, index)}
                      handle={handle}
                    />
                    {free > 1 && pickedIn(POOL).length < free && church.organizations.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelection(allSeats(POOL, free))}
                        className="min-h-10 text-xs font-bold text-teal-700 underline dark:text-teal-300"
                      >
                        Selecionar todas as {free}
                      </button>
                    )}
                  </>
                )}
                {distributes && church.organizations.length > 0 && !selected && (
                  <p className="text-[11px] text-slate-500">
                    Toque nas vagas e depois no ministério. Também dá para arrastar, ou usar − e +.
                  </p>
                )}
              </section>
            )}

            {!church.organizations.length && <p className="text-sm text-slate-500">Nenhum ministério na igreja ainda.</p>}
            <ul className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {church.organizations.map((ministry) => (
                <MinistryCard
                  key={ministry.id}
                  church={church}
                  ministry={ministry}
                  type={types[ministry.id]}
                  busy={seatAction.busy || other.busy}
                  drag={drag}
                  handleProps={handle(ministry.id, openMove(ministry.id))}
                  picked={pickedIn(ministry.id)}
                  onToggle={(index) => toggle(ministry.id, index)}
                  onPickAll={() => setSelection(allSeats(ministry.id, sharedSpare(ministry)))}
                  handle={handle}
                  receive={
                    selected && selected.from !== ministry.id
                      ? { count: selected.picked.length, run: () => moveSeats(selected.from, ministry.id, selected.picked.length) }
                      : undefined
                  }
                  onStep={(from, to) => moveSeats(from, to, 1)}
                  onSet={(value) =>
                    void applySeats(
                      (now) => [{ id: ministry.id, from: now.organizations.find((m) => m.id === ministry.id)?.seats ?? null, to: value }],
                      value === null ? `${ministry.name} voltou a usar as vagas livres.` : `${ministry.name}: ${seatsText(value)}.`,
                    )
                  }
                  onUnlink={() => unlink(ministry)}
                  onView={
                    canView && reads
                      ? () => {
                          scroll.current = window.scrollY;
                          setViewing(ministry.id);
                        }
                      : undefined
                  }
                />
              ))}
            </ul>
          </>
        )}

        {current === 'pedidos' && seatAsks && (capacity !== null || seatAsks.length > 0) && (
          <section className="mx-auto max-w-xl">
            <ChurchSeatRequests
              requests={seatAsks}
              available={church.available ?? null}
              answers={church.role !== 'VIEWER'}
              unlimited={capacity === null}
              onAnswered={async () => {
                await onChanged();
                await loadSeatAsks();
              }}
            />
          </section>
        )}

        {/* Fica montada para o aviso de pedidos aparecer no início. */}
        {admin && seats && (
          <section hidden={current !== 'pedidos'} className={`${card} mx-auto max-w-xl`}>
            <Requests church={church} onChanged={() => void onChanged()} onCount={setRequests} />
          </section>
        )}

        {current === 'codigo' && shownCode && (
          <section className="mx-auto max-w-xl space-y-3">
            <CodeBox
              label="Código da igreja"
              code={shownCode}
              hint="Quem administra um ministério usa este código em Configurações para entrar na igreja."
            >
              {admin && (
                <button type="button" disabled={other.busy} onClick={newCode} className={secondary}>
                  <RefreshCw className="h-3.5 w-3.5" /> Gerar novo código
                </button>
              )}
            </CodeBox>
          </section>
        )}

        {current === 'responsaveis' && (
          <section className={`${card} mx-auto max-w-xl`}>
            <ChurchAdminsList church={church} onChanged={() => void onChanged()} onNewCode={newCode} />
          </section>
        )}

        {current === 'mais' && (
          <section className="mx-auto max-w-xl space-y-3">
            {onMinistry && (
              <button type="button" onClick={onMinistry} className={`${primary} w-full`}>
                Criar ou entrar em um ministério
              </button>
            )}
            <button type="button" onClick={onInvite} className={`${secondary} w-full`}>
              Tenho um convite de responsável por igreja
            </button>
            {admin && <DeleteChurch church={church} onChanged={onChanged} />}
            <div className="flex flex-wrap justify-center gap-x-6">
              <button type="button" onClick={onLogout} className="min-h-11 text-xs font-bold text-slate-600">
                Sair da conta
              </button>
              {!onBack && (
                <button type="button" onClick={onDeleteAccount} className="min-h-11 text-xs font-bold text-rose-700">
                  Excluir minha conta
                </button>
              )}
            </div>
            <nav className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs font-semibold text-slate-600">
              <a className="underline" href="/termos">Termos de uso</a>
              <a className="underline" href="/privacidade">Privacidade</a>
            </nav>
          </section>
        )}
      </main>

      {/* O erro fica à vista mesmo com a tela rolada. */}
      {seatAction.error && !move && (
        <div
          role="alert"
          className={`fixed left-3 right-3 z-30 ${selected ? 'bottom-[9rem] md:bottom-24' : 'bottom-[4.75rem] md:bottom-6'} mx-auto flex max-w-md items-center gap-2 rounded-2xl bg-rose-700 py-2 pl-4 pr-2 text-xs font-semibold text-white shadow-xl`}
        >
          <span className="min-w-0 flex-1 break-words">{seatAction.error}</span>
          <button type="button" aria-label="Fechar erro" onClick={() => seatAction.setError(null)} className="flex h-11 w-9 items-center justify-center">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {selected && current === 'inicio' && (
        <div
          aria-label="Vagas selecionadas"
          role="group"
          className="fixed bottom-[4.75rem] left-3 right-3 z-30 mx-auto flex max-w-md items-center gap-2 rounded-2xl bg-indigo-700 py-2 pl-4 pr-2 text-white shadow-xl md:bottom-6"
        >
          <p role="status" className="min-w-0 flex-1">
            <span className="block text-sm font-extrabold">
              {selected.picked.length === 1 ? '1 vaga selecionada' : `${selected.picked.length} vagas selecionadas`}
            </span>
            <span className="block text-[11px] text-indigo-100">
              {seatAction.busy ? 'Movendo…' : 'Toque no destino ou arraste.'}
            </span>
          </p>
          <button type="button" disabled={seatAction.busy} onClick={() => setSelection(null)} className="min-h-11 rounded-xl bg-white/15 px-4 text-xs font-extrabold">
            Cancelar
          </button>
        </div>
      )}

      {done && distributes && !selected && (
        <div
          role="status"
          className="fixed bottom-[4.75rem] left-3 right-3 z-30 mx-auto flex max-w-md items-center gap-2 rounded-2xl bg-slate-900 py-2 pl-4 pr-2 text-xs font-semibold text-white shadow-xl md:bottom-6"
        >
          <span className="min-w-0 flex-1 break-words">{done.message}</span>
          <button type="button" disabled={seatAction.busy} onClick={undo} className="flex min-h-11 items-center gap-1 rounded-xl bg-white/15 px-3 font-extrabold">
            <Undo2 className="h-4 w-4" /> Desfazer
          </button>
          <button type="button" aria-label="Fechar aviso" onClick={() => setDone(null)} className="flex h-11 w-9 items-center justify-center">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <nav
        aria-label="Seções da igreja"
        className="safe-area-pb fixed bottom-0 left-0 right-0 z-40 flex border-t border-slate-200 bg-white px-1 pt-1 md:hidden"
      >
        {tabs.map((t) => tabButton(t, true))}
      </nav>

      {drag && (
        <div
          aria-hidden="true"
          style={{ left: drag.x, top: drag.y }}
          className="pointer-events-none fixed z-50 flex -translate-x-1/2 -translate-y-[130%] items-center gap-1.5 whitespace-nowrap rounded-full bg-teal-700 px-4 py-2 text-sm font-extrabold text-white shadow-2xl"
        >
          <User className="h-4 w-4" /> {seatsText(selected?.from === drag.from ? selected.picked.length : 1)}
        </div>
      )}

      {move && (
        <MoveSheet
          church={church}
          from={move.from}
          initialTo={move.to}
          initialCount={move.count}
          busy={seatAction.busy}
          error={seatAction.error}
          onMove={(to, count) => moveSeats(move.from, to, count)}
          onClose={() => {
            setMove(null);
            seatAction.setError(null);
          }}
        />
      )}
    </div>
  );
};

const DeleteChurch: React.FC<{ church: api.Church; onChanged: ChurchDashboardProps['onChanged'] }> = ({ church, onChanged }) => {
  const { busy, error, run } = useAction();
  return (
    <div className="space-y-2 rounded-2xl border border-rose-200 p-4">
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          // Só quem tinha plano pago ou isenção ganha o prazo.
          const grace =
            church.exempt || (church.plan && church.plan !== 'free')
              ? ' Cada um fica 30 dias sem limite para escolher um plano.'
              : '';
          const question = `Apagar a ${titled(church.name)}?\n\nA igreja será apagada. Os ministérios continuam existindo, independentes, com escalas, músicas e membros.${grace}\n\nNão dá para desfazer.`;
          if (!confirm(question)) return;
          void run(async () => {
            await api.deleteChurch(church.id);
            await onChanged();
          });
        }}
        className={`${danger} w-full`}
      >
        Apagar igreja
      </button>
      <Failure message={error} />
    </div>
  );
};
