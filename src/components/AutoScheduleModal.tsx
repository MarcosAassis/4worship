import React, { useContext, useState } from 'react';
import { Minus, Plus, Sparkles, Trash2, X } from 'lucide-react';
import type { AvailabilityPeriod, InstrumentType, User, WorshipEvent } from '../types';
import {
  applyPicks,
  canSuggestFor,
  eventNotes,
  openSlots,
  rankCandidates,
  suggestMany,
  suggestPositions,
  withPicks,
  type Plan,
  type Position,
} from '../services/autoSchedule';
import { FunctionOptions, MinistryKind } from './functionOptions';
import { formatDate, nowIn } from '../services/dates';
import { newId } from '../services/ids';

interface AutoScheduleModalProps {
  /** Rascunhos que podem receber sugestão, em qualquer ordem. */
  targets: WorshipEvent[];
  events: WorshipEvent[];
  users: User[];
  periods?: AvailabilityPeriod[];
  /** Fuso em que o culto começa (igreja na nuvem, aparelho no modo local). */
  timeZone?: string;
  onApply: (updated: WorshipEvent[]) => void;
  onClose: () => void;
}

const memberIds = () => ({ id: newId('mem'), token: `tok_${Math.random().toString(36).slice(2, 11)}` });
const card = 'space-y-3 rounded-xl border border-slate-200 p-3';
const stepper = 'flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40';
const select = 'w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs text-slate-900';

export function AutoScheduleModal({ targets, events, users, periods, timeZone, onApply, onClose }: AutoScheduleModalProps) {
  const sorted = [...targets].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  const several = sorted.length > 1;
  const [selected, setSelected] = useState<string[]>(() => sorted.slice(0, 4).map((e) => e.id));
  const [edited, setEdited] = useState<Record<string, Position[]>>({});
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [skipped, setSkipped] = useState<string[] | null>(null);
  const offered = useContext(FunctionOptions);
  const type = useContext(MinistryKind);

  const chosen = sorted.filter((e) => selected.includes(e.id));
  const positionsOf = (event: WorshipEvent) => edited[event.id] ?? suggestPositions(event, events, type).positions;
  const setQuantity = (event: WorshipEvent, instrument: InstrumentType, quantity: number) => {
    const list = positionsOf(event);
    const next = list.some((p) => p.instrument === instrument)
      ? list.map((p) => (p.instrument === instrument ? { instrument, quantity } : p))
      : [...list, { instrument, quantity }];
    setEdited((all) => ({ ...all, [event.id]: next }));
  };

  const generate = () => {
    setSkipped(null);
    setPlans(suggestMany(chosen.map((e) => ({ eventId: e.id, positions: positionsOf(e) })), events, users, nowIn(timeZone)));
  };

  /** Dados atuais somados à prévia: é contra eles que se escolhe outra pessoa. */
  const preview = (plans ?? []).reduce(
    (list, plan) => list.map((e) => (e.id === plan.eventId ? withPicks(e, plan.picks, users) : e)),
    events,
  );
  const changePicks = (eventId: string, change: (picks: Plan['picks']) => Plan['picks']) =>
    setPlans((all) => all?.map((p) => (p.eventId === eventId ? { ...p, picks: change(p.picks) } : p)) ?? null);

  const total = plans?.reduce((n, p) => n + p.picks.length, 0) ?? 0;

  const apply = () => {
    const updated: WorshipEvent[] = [];
    const refused: string[] = [];
    let current = events;
    for (const plan of plans ?? []) {
      const event = current.find((e) => e.id === plan.eventId);
      if (!event) {
        refused.push('Uma das escalas foi excluída.');
        continue;
      }
      if (plan.picks.length && event.status === 'DRAFT' && !canSuggestFor(event, timeZone)) {
        refused.push(`${event.title}: o culto já começou.`);
        continue;
      }
      const result = applyPicks(event, plan.picks, current, users, memberIds);
      refused.push(...result.skipped.map((text) => `${event.title}: ${text}`));
      if (result.event !== event) {
        updated.push(result.event);
        current = current.map((e) => (e.id === event.id ? result.event : e));
      }
    }
    onApply(updated);
    if (refused.length) setSkipped(refused);
    else onClose();
  };

  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center overflow-y-auto bg-slate-900/60 p-2 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Sugerir equipe"
        className="my-auto flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Sparkles className="h-4 w-4 text-indigo-600" /> {several ? 'Sugerir equipes' : 'Sugerir equipe'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {plans ? 'Confira, troque ou retire antes de aplicar.' : 'Diga quantas pessoas de cada função.'}
            </p>
          </div>
          <button onClick={onClose} aria-label="Fechar" className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs text-slate-700">
          {skipped ? (
            <div role="alert" className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
              <p className="font-bold">Aplicado, mas estas sugestões ficaram de fora:</p>
              {skipped.map((text) => (
                <p key={text}>{text}</p>
              ))}
            </div>
          ) : !plans ? (
            sorted.map((event) => {
              const active = selected.includes(event.id);
              const positions = positionsOf(event);
              return (
                <section key={event.id} data-testid="auto-event" className={card}>
                  <label className="flex items-start gap-2">
                    {several && (
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() =>
                          setSelected((ids) => (active ? ids.filter((id) => id !== event.id) : [...ids, event.id]))
                        }
                        className="mt-0.5 h-4 w-4"
                      />
                    )}
                    <span>
                      <strong className="block text-slate-900">{event.title}</strong>
                      <span className="text-slate-500">
                        {formatDate(event.date)} às {event.time} · {event.members.length} já na escala
                      </span>
                    </span>
                  </label>
                  {active && (
                    <>
                      <p className="text-slate-500">{suggestPositions(event, events, type).source}</p>
                      <ul className="space-y-1.5">
                        {positions.map(({ instrument, quantity }) => (
                          <li key={instrument} className="flex items-center justify-between gap-2">
                            <span className="min-w-0 font-semibold text-slate-800">{instrument}</span>
                            <span className="flex shrink-0 items-center gap-2">
                              <button
                                className={stepper}
                                aria-label={`Menos ${instrument}`}
                                disabled={quantity === 0}
                                onClick={() => setQuantity(event, instrument, quantity - 1)}
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="w-4 text-center font-bold text-slate-900">{quantity}</span>
                              <button
                                className={stepper}
                                aria-label={`Mais ${instrument}`}
                                disabled={quantity >= 9}
                                onClick={() => setQuantity(event, instrument, quantity + 1)}
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </span>
                          </li>
                        ))}
                      </ul>
                      <select
                        aria-label="Adicionar função"
                        value=""
                        onChange={(e) => e.target.value && setQuantity(event, e.target.value as InstrumentType, 1)}
                        className={select}
                      >
                        <option value="">Adicionar função…</option>
                        {offered.filter((i) => !positions.some((p) => p.instrument === i)).map((i) => (
                          <option key={i}>{i}</option>
                        ))}
                      </select>
                    </>
                  )}
                </section>
              );
            })
          ) : (
            plans.map((plan) => {
              const event = events.find((e) => e.id === plan.eventId);
              if (!event) return null;
              const shown = preview.find((e) => e.id === event.id)!;
              // Quem pode entrar no lugar, considerando o restante da prévia.
              const options = (instrument: InstrumentType, replacing?: string) =>
                rankCandidates(
                  instrument,
                  { ...shown, members: shown.members.filter((m) => !replacing || m.userId !== replacing) },
                  preview,
                  users,
                  nowIn(timeZone),
                ).eligible;
              const missing = openSlots(shown, positionsOf(event));
              return (
                <section key={event.id} data-testid="auto-plan" className={card}>
                  <div>
                    <strong className="block text-slate-900">{event.title}</strong>
                    <span className="text-slate-500">
                      {formatDate(event.date)} às {event.time}
                    </span>
                  </div>
                  {eventNotes(event, preview, users, periods).map((note) => (
                    <p key={note} className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-900">
                      {note}
                    </p>
                  ))}
                  {event.members.length > 0 && (
                    <p className="text-slate-500">
                      Já na escala (mantidos):{' '}
                      {event.members
                        .map((m) => `${m.user.name} (${m.instrument}${m.status === 'DECLINED' ? ', recusou' : ''})`)
                        .join(', ')}
                    </p>
                  )}
                  <ul className="space-y-2">
                    {plan.picks.map((pick) => {
                      const name = users.find((u) => u.id === pick.userId)?.name ?? 'Pessoa removida';
                      const others = options(pick.instrument, pick.userId).filter((c) => c.userId !== pick.userId);
                      return (
                        <li key={`${pick.instrument}-${pick.userId}`} data-testid="auto-pick" className="rounded-lg bg-slate-50 p-2.5">
                          <p className="font-bold text-indigo-700">{pick.instrument}</p>
                          <div className="mt-1 flex items-center gap-2">
                            <select
                              aria-label={`Pessoa em ${pick.instrument}`}
                              value={pick.userId}
                              onChange={(e) => {
                                const next = others.find((c) => c.userId === e.target.value);
                                if (!next) return;
                                changePicks(plan.eventId, (picks) =>
                                  picks.map((p) =>
                                    p === pick ? { ...pick, userId: next.userId, reason: `Trocado por você · ${next.reason}` } : p,
                                  ),
                                );
                              }}
                              className={select}
                            >
                              <option value={pick.userId}>{name}</option>
                              {others.map((c) => (
                                <option key={c.userId} value={c.userId}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                            <button
                              aria-label={`Retirar ${name}`}
                              onClick={() => changePicks(plan.eventId, (picks) => picks.filter((p) => p !== pick))}
                              className={`${stepper} shrink-0 text-rose-700`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <p className="mt-1 break-words text-slate-500">{pick.reason}</p>
                        </li>
                      );
                    })}
                  </ul>
                  {missing.map(({ instrument, quantity }) => {
                    const free = options(instrument);
                    const why = plan.unfilled.find((u) => u.instrument === instrument)?.reason;
                    return (
                      <div key={instrument} data-testid="auto-unfilled" className="space-y-1.5 rounded-lg border border-rose-200 bg-rose-50 p-2.5">
                        <p className="font-bold text-rose-700">
                          Sem preencher: {instrument} ({quantity})
                        </p>
                        <p className="break-words text-slate-700">
                          {why ?? (free.length ? 'Vaga aberta por você.' : 'Não há mais ninguém disponível.')}
                        </p>
                        {free.length > 0 && (
                          <select
                            aria-label={`Escolher para ${instrument}`}
                            value=""
                            onChange={(e) => {
                              const next = free.find((c) => c.userId === e.target.value);
                              if (!next) return;
                              changePicks(plan.eventId, (picks) => [
                                ...picks,
                                { instrument, userId: next.userId, reason: `Escolhido por você · ${next.reason}` },
                              ]);
                            }}
                            className={select}
                          >
                            <option value="">Escolher pessoa…</option>
                            {free.map((c) => (
                              <option key={c.userId} value={c.userId}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    );
                  })}
                  {!plan.picks.length && !missing.length && (
                    <p className="text-slate-500">A escala já tem todas as funções pedidas.</p>
                  )}
                </section>
              );
            })
          )}
        </div>

        <div className="space-y-2 border-t border-slate-200 px-4 py-3 text-xs">
          {plans && !skipped && (
            <p className="text-slate-500">Fica como rascunho: nada é publicado e ninguém é avisado.</p>
          )}
          <div className="flex justify-end gap-2">
            {skipped ? (
              <button onClick={onClose} className="rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white">
                Entendi
              </button>
            ) : (
              <>
                <button onClick={plans ? () => setPlans(null) : onClose} className="px-3 py-2 font-semibold text-slate-600">
                  {plans ? 'Voltar' : 'Cancelar'}
                </button>
                <button
                  onClick={plans ? apply : generate}
                  disabled={plans ? total === 0 : chosen.length === 0}
                  className="rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white disabled:opacity-40"
                >
                  {plans ? 'Aplicar como rascunho' : 'Ver sugestão'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
