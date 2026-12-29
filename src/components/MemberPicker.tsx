import React, { useState } from 'react';
import { AlertTriangle, Plus, Search, X } from 'lucide-react';
import type { InstrumentType, User, WorshipEvent } from '../types';
import { INSTRUMENTS } from '../services/autoSchedule';
import { formatDate } from '../services/dates';
import { initials, relativeDay, searchText } from '../services/songMedia';
import {
  defaultInstrument,
  heldInstruments,
  RECENT_DAYS,
  servingSummary,
  unavailability,
  type Choice,
  type Serving,
} from '../services/roster';

interface MemberPickerProps {
  users: User[];
  /** Culto que está sendo montado (no cadastro, ainda sem id). */
  event: WorshipEvent;
  events: WorshipEvent[];
  today: string;
  chosen: Choice[];
  onChange: (chosen: Choice[]) => void;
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
export const MemberPicker: React.FC<MemberPickerProps> = ({ users, event, events, today, chosen, onChange }) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');

  const team = users.filter((u) => !u.removedAt);
  const wantedBy = (key: string): InstrumentType[] =>
    key === 'voices' ? VOICES : key ? [key as InstrumentType] : [];
  const wanted = wantedBy(filter);
  const matches = (user: User, key: string) => !key || wantedBy(key).some((i) => user.instruments.includes(i));
  const filters = [
    { key: '', label: 'Todos' },
    { key: 'voices', label: 'Vozes' },
    ...INSTRUMENTS.map((i) => ({ key: i as string, label: i as string })),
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
    // Disponíveis primeiro; entre eles, quem serviu menos e há mais tempo.
    .sort(
      (a, b) =>
        a.group - b.group ||
        a.serving.count - b.serving.count ||
        (a.serving.last ?? '').localeCompare(b.serving.last ?? '') ||
        a.user.name.localeCompare(b.user.name, 'pt-BR'),
    );

  const update = (userId: string, instruments: Choice['instruments']) =>
    onChange(
      instruments.length
        ? chosen.map((c) => (c.userId === userId ? { ...c, instruments } : c))
        : chosen.filter((c) => c.userId !== userId),
    );
  const toggle = (user: User, held: InstrumentType[]) =>
    onChange(
      chosen.some((c) => c.userId === user.id)
        ? chosen.filter((c) => c.userId !== user.id)
        : [
            ...chosen,
            // Quem já está na escala começa com o que tem: trocar aqui substitui.
            { userId: user.id, instruments: held.length ? [...held] : [defaultInstrument(user, held, wanted)] },
          ],
    );

  return (
    <div
      className="space-y-2"
      // Dentro do cadastro da escala, Enter na busca, na caixa ou na função não pode criar o culto.
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLElement).matches('input, select') && e.preventDefault()}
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

      <div role="group" aria-label="Filtrar por função" className="flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap">
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-[11px] font-bold ${
              filter === f.key ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <ul className="max-h-[45vh] space-y-1 overflow-y-auto sm:max-h-80">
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
                  <span className="block break-words text-slate-500">
                    {user.instruments.join(', ') || 'Sem função cadastrada'}
                  </span>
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
                <div className="space-y-1.5 pl-6">
                  {choice.instruments.map((instrument, index) => {
                    const taken = choice.instruments.filter((_, i) => i !== index);
                    const others = INSTRUMENTS.filter((i) => !user.instruments.includes(i));
                    const option = (i: InstrumentType) => (
                      <option key={i} value={i} disabled={taken.includes(i)}>
                        {i}
                      </option>
                    );
                    return (
                      <div key={index} className="flex items-center gap-1.5">
                        <select
                          aria-label={`Função de ${user.name} neste culto`}
                          value={instrument}
                          onChange={(e) =>
                            update(
                              user.id,
                              choice.instruments.map((v, i) => (i === index ? (e.target.value as InstrumentType) : v)),
                            )
                          }
                          className={`w-full min-w-0 rounded-lg border bg-white px-2 py-1.5 text-xs font-bold text-indigo-700 ${
                            instrument ? 'border-slate-200' : 'border-amber-400'
                          }`}
                        >
                          <option value="">Escolha a função…</option>
                          {user.instruments.length > 0 && (
                            <optgroup label="Funções da pessoa">{user.instruments.map(option)}</optgroup>
                          )}
                          <optgroup label="Outras funções">{others.map(option)}</optgroup>
                        </select>
                        {choice.instruments.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Tirar esta função de ${user.name}`}
                            onClick={() => update(user.id, choice.instruments.filter((_, i) => i !== index))}
                            className="shrink-0 rounded-lg p-1.5 text-slate-500"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {held.length > 0 && (
                    <p className="text-[11px] text-slate-500">
                      Fica com o que estiver escolhido aqui. Para servir em duas funções, use “Outra função”.
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => update(user.id, [...choice.instruments, ''])}
                    className="flex items-center gap-1 py-0.5 text-[11px] font-bold text-indigo-700"
                  >
                    <Plus className="h-3 w-3" /> Outra função
                  </button>
                </div>
              )}
            </li>
          );
        })}
        {!rows.length && (
          <li className="p-3 text-center text-xs text-slate-500">
            {team.length ? 'Ninguém com esse nome ou função.' : 'A equipe ainda está vazia.'}
          </li>
        )}
      </ul>
    </div>
  );
};
