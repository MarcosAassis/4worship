// Editar escala: as mudanças ficam num rascunho e só vão para a escala ao concluir.
import type { ScheduleMember, WorshipEvent } from '../types';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Leva para a escala de agora só o que a pessoa mudou entre `base` (quando abriu a edição) e `draft`.
 * Assim uma resposta ou outra alteração que chegou no meio não é desfeita.
 */
export function mergeEdit(base: WorshipEvent, draft: WorshipEvent, current: WorshipEvent): WorshipEvent {
  const next: Record<string, unknown> = { ...current };
  for (const key of new Set([...Object.keys(base), ...Object.keys(draft)])) {
    if (key === 'members') continue;
    const value = (draft as unknown as Record<string, unknown>)[key];
    if (!same(value, (base as unknown as Record<string, unknown>)[key])) next[key] = value;
  }

  const before = new Map(base.members.map((m) => [m.id, m]));
  const after = new Map(draft.members.map((m) => [m.id, m]));
  const members: ScheduleMember[] = current.members
    // Tirado na edição.
    .filter((m) => !before.has(m.id) || after.has(m.id))
    // Mudado na edição; o resto fica como está agora.
    .map((m) => (after.has(m.id) && !same(after.get(m.id), before.get(m.id)) ? after.get(m.id)! : m));
  const taken = new Set(members.map((m) => `${m.userId}|${m.instrument}`));
  for (const m of draft.members) {
    if (!before.has(m.id) && !taken.has(`${m.userId}|${m.instrument}`)) members.push(m);
  }
  next.members = members;
  return next as unknown as WorshipEvent;
}

export const hasEdits = (base: WorshipEvent, draft: WorshipEvent) => !same(base, draft);
