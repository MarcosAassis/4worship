import React, { useContext, useState } from 'react';
import { AlertTriangle, Search } from 'lucide-react';
import type { InstrumentType, User, WorshipEvent } from '../types';
import { ALL_FUNCTIONS, functionsOf } from '../services/ministry';
import { MinistryKind } from './functionOptions';
import { formatDate } from '../services/dates';
import { initials, relativeDay, searchText } from '../services/songMedia';
import {
  defaultInstrument,
  heldInstruments,
  heldKey,
  RECENT_DAYS,
  servingSummary,
  unavailability,
  type Choice,
  type Serving,
} from '../services/roster';
import { FunctionsButton, FunctionsDialog } from './FunctionsDialog';

interface MemberPickerProps {
  users: User[];
  /** Culto que está sendo montado (no cadastro, ainda sem id). */
  event: WorshipEvent;
  events: WorshipEvent[];
  today: string;
  chosen: Choice[];
  onChange: (chosen: Choice[]) => void;
  /** Dentro de uma janela própria: a lista não ganha rolagem separada. */
  tall?: boolean;
  /** Numa escala já criada: quem já está sai da lista (a função se troca em “Alterar”). */
  hideHeld?: boolean;
}

const VOICES: InstrumentType[] = ['Vocal Líder', 'Backing Vocal'];
const shortDate = (date: string) => formatDate(date).replace(/^.*?(\d{2}\/\d{2}).*$/, '$1');

function servingText({ count, last, next }: Serving, today: string): string {
  const parts = [
    last
      ? `Serviu ${relativeDay(last, today).toLowerCase()} (${shortDate(last)}) · ${count}× em ${RECENT_DAYS} dias`
      : 'Ainda sem culto servido',
  ];
  if (next) parts.push(`próxima: ${shortDate(next)}`);
  return parts.join(' · ');
}

/**
 * Busca por nome, filtra por função, marca várias pessoas e já define a função de cada uma.
 * Só para a liderança: mostra o motivo da indisponibilidade.
 */
export const MemberPicker: React.FC<MemberPickerProps> = ({ users, event, events, today, chosen, onChange, tall = false, hideHeld = false }) => {
  const type = useContext(MinistryKind);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  /** Pessoa com a janela de funções aberta. */
  const [editing, setEditing] = useState<string | null>(null);

  const team = users.filter((u) => !u.removedAt);
  const wantedBy = (key: string): InstrumentType[] =>
    key === 'voices' ? VOICES : key ? [key as InstrumentType] : [];
  const wanted = wantedBy(filter);
  const matches = (user: User, key: string) => !key || wantedBy(key).some((i) => user.instruments.includes(i));
  const filters = [
    { key: '', label: 'Todos' },
    { key: 'voices', label: 'Vozes' },
    ...[...new Set([...functionsOf(type), ...ALL_FUNCTIONS])].map((i) => ({ key: i as string, label: i as string })),
  ].filter((f) => !f.key || team.some((u) => matches(u, f.key)));

  const text = searchText(query);
  const rows = team
    .filter((user) => matches(user, filter) && searchText(user.name).includes(text))
    .map((user) => {
      const held = heldInstruments(event, user.id);
      const blocked = unavailability(user, event, events);
      const serving = servingSummary(user.id, events, today, event.id);
      return { user, held, blocked, serving, group: blocked ? 2 : held.length ? 1 : 0 };
    })
    .filter((row) => !hideHeld || !row.held.length)
    // Disponíveis primeiro; entre eles, quem serviu menos e há mais tempo.
    .sort(
      (a, b) =>
        a.group - b.group ||
        a.serving.count - b.serving.count ||
        (a.serving.last ?? '').localeCompare(b.serving.last ?? '') ||
        a.user.name.localeCompare(b.user.name, 'pt-BR'),
    );

  const pick = (userId: string, instruments: InstrumentType[]) => {
    const others = chosen.filter((c) => c.userId !== userId);
    const choice: Choice = { userId, instruments, base: heldKey(event, userId) };
    if (!instruments.length) onChange(others);
    else if (others.length === chosen.length) onChange([...chosen, choice]);
    else onChange(chosen.map((c) => (c.userId === userId ? choice : c)));
  };
  // Com uma função só e fora da escala não há o que perguntar: marca direto.
  const toggle = (user: User, held: InstrumentType[]) => {
    if (chosen.some((c) => c.userId === user.id)) pick(user.id, []);
    else if (!held.length && user.instruments.length === 1) pick(user.id, [user.instruments[0]]);
    else setEditing(user.id);
  };

  const edited = team.find((u) => u.id === editing);
  const editedHeld = edited ? heldInstruments(event, edited.id) : [];
  const initialFor = (user: User, held: InstrumentType[]) =>
    chosen.find((c) => c.userId === user.id)?.instruments ??
    // Quem já está na escala começa com o que tem: trocar aqui substitui.
    (held.length ? held : [defaultInstrument(user, held, wanted)].filter((i): i is InstrumentType => Boolean(i)));

  return (
    <div
      className="space-y-2"
      // Dentro do cadastro da escala, Enter na busca ou na caixa não pode criar o culto.
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLElement).matches('input') && e.preventDefault()}
    >
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          type="search"
          aria-label="Buscar pessoa pelo nome"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar pelo nome..."
          className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        />
      </div>

      <select
        aria-label="Filtrar por função"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
      >
        {filters.map((f) => (
          <option key={f.key} value={f.key}>
            {f.key ? f.label : 'Todas as funções'}
          </option>
        ))}
      </select>

      <ul className={`space-y-1 ${tall ? '' : 'max-h-[45vh] overflow-y-auto sm:max-h-80'}`}>
        {rows.map(({ user, held, blocked, serving }) => {
          const choice = chosen.find((c) => c.userId === user.id);
          return (
            <li
              key={user.id}
              data-testid="member-option"
              className={`space-y-2 rounded-lg border p-2 ${
                choice ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white'
              }`}
            >
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  aria-label={user.name}
                  checked={Boolean(choice)}
                  onChange={() => toggle(user, held)}
                  className="mt-2 h-4 w-4 shrink-0 accent-indigo-600"
                />
                <span
                  aria-hidden
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-bold text-indigo-700 ${blocked ? 'opacity-50' : ''}`}
                >
                  {initials(user.name)}
                </span>
                <span className="min-w-0 flex-1 text-[11px]">
                  <span className="block truncate text-xs font-bold text-slate-900">{user.name}</span>
                  <span className="block text-slate-500">{servingText(serving, today)}</span>
                  {held.length > 0 && (
                    <span className="mt-1 inline-block rounded-md bg-emerald-50 px-1.5 py-0.5 font-bold text-emerald-700">
                      Já na escala: {held.join(', ')}
                    </span>
                  )}
                  {blocked && (
                    <span className="mt-1 flex items-start gap-1 rounded-md bg-amber-50 px-1.5 py-1 font-semibold text-amber-800">
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                      <span className="min-w-0 break-words">
                        Indisponível: {blocked.text}
                        {blocked.detail && ` (${blocked.detail})`}
                      </span>
                    </span>
                  )}
                </span>
              </label>

              {choice && (
                <div className="pl-6">
                  <FunctionsButton name={user.name} instruments={choice.instruments} onClick={() => setEditing(user.id)} />
                </div>
              )}
            </li>
          );
        })}
        {!rows.length && (
          <li className="p-3 text-center text-xs text-slate-500">
            {!team.length
              ? 'A equipe ainda está vazia.'
              : hideHeld && !query && !filter
                ? 'Todos da equipe já estão nesta escala.'
                : 'Ninguém com esse nome ou função.'}
          </li>
        )}
      </ul>

      {edited && (
        <FunctionsDialog
          key={edited.id}
          name={edited.name}
          own={edited.instruments}
          initial={initialFor(edited, editedHeld)}
          version={heldKey(event, edited.id)}
          hint={
            editedHeld.length
              ? `Já na escala: ${editedHeld.join(', ')}. Fica só com o que estiver marcado; vale depois de salvar.`
              : 'Marque mais de uma só se a pessoa for servir em todas.'
          }
          emptyLabel="Desmarcar pessoa"
          onConfirm={(instruments) => {
            pick(edited.id, instruments);
            setEditing(null);
          }}
          onCancel={() => setEditing(null)}
        />
      )}
    </div>
  );
};
