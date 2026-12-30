// Contas do remanejamento de vagas entre ministérios. Sem banco: recebe quem grava.

/** O lado "Vagas livres" de um movimento. */
export const POOL = 'pool';

export interface SeatChange {
  id: string;
  from: number | null;
  to: number | null;
}

interface SeatsChurch {
  available?: number | null;
  organizations: { id: string; seats?: number | null; used?: number }[];
}

/** Códigos que o tradutor de erros do app (errorMessage) conhece. */
const STALE = 'seats_changed';

const find = (church: SeatsChurch, id: string) => {
  const ministry = church.organizations.find((m) => m.id === id);
  if (!ministry) throw new Error(STALE);
  return ministry;
};

/** O que gravar para levar `count` vagas de um lado ao outro. */
export function planMove(church: SeatsChurch, from: string, to: string, count: number): SeatChange[] {
  const changes: SeatChange[] = [];
  if (from === POOL) {
    if (church.available != null && count > church.available) throw new Error(STALE);
  } else {
    const source = find(church, from);
    const fixed = source.seats ?? null;
    if (fixed === null || fixed - count < (source.used ?? 0)) throw new Error(STALE);
    changes.push({ id: from, from: fixed, to: fixed - count });
  }
  if (to !== POOL) {
    const target = find(church, to);
    const used = target.used ?? 0;
    changes.push({ id: to, from: target.seats ?? null, to: Math.max(target.seats ?? used, used) + count });
  }
  return changes;
}

/** Volta ao que era, se ninguém mexeu depois. */
export function undoChanges(church: SeatsChurch, changes: SeatChange[]): SeatChange[] {
  return changes.map((change) => {
    if ((find(church, change.id).seats ?? null) !== change.to) throw new Error(STALE);
    return { id: change.id, from: change.to, to: change.from };
  });
}

/** Quem libera vaga vai primeiro (tirar o número também libera). */
const frees = (change: SeatChange) => change.to === null || (change.from !== null && change.to < change.from);

export async function runChanges(changes: SeatChange[], save: (id: string, seats: number | null) => Promise<unknown>) {
  const ordered = [...changes].sort((a, b) => Number(frees(b)) - Number(frees(a)));
  const saved: SeatChange[] = [];
  try {
    for (const change of ordered) {
      await save(change.id, change.to);
      saved.push(change);
    }
  } catch (failure) {
    for (const change of saved.reverse()) {
      try {
        await save(change.id, change.from);
      } catch {
        throw new Error('seats_half_moved');
      }
    }
    throw failure;
  }
}

/**
 * O que dizer antes de aprovar: com quantas vagas fixas o ministério fica e, se hoje ele divide as livres
 * e passaria a poder usar menos do que pode agora, avisar.
 */
export function approvalText(
  name: string,
  ministry: { seats: number | null; used: number },
  count: number,
  available: number | null,
) {
  const total = Math.max(ministry.seats ?? 0, ministry.used) + count;
  const today = available === null ? null : ministry.used + available;
  const less = ministry.seats === null && today !== null && total < today;
  return `Dar ${count} ${count === 1 ? 'vaga' : 'vagas'} a mais para ${name}?\n\nO ministério passa a ter ${total} ${total === 1 ? 'vaga fixa' : 'vagas fixas'}.${
    less ? `\n\nAtenção: hoje ele divide as vagas livres e pode chegar a ${today}. Com o número fixo, ficará limitado a ${total}.` : ''
  }`;
}

/** Quanto dá para aprovar de um pedido: o que foi pedido, limitado às vagas livres (null: sem limite). */
export const maxGrant = (amount: number, available: number | null) =>
  Math.max(0, available === null ? amount : Math.min(amount, available));

/** Vagas marcadas na tela: sempre de um lado só (as livres ou um ministério). */
export interface SeatSelection {
  from: string;
  picked: number[];
}

/** Marca ou desmarca uma vaga; tocar em outro lado começa uma seleção nova. */
export function toggleSeat(selection: SeatSelection | null, from: string, index: number): SeatSelection | null {
  const before = selection?.from === from ? selection.picked : [];
  const picked = before.includes(index) ? before.filter((i) => i !== index) : [...before, index];
  return picked.length ? { from, picked } : null;
}

export const allSeats = (from: string, count: number): SeatSelection | null =>
  count > 0 ? { from, picked: Array.from({ length: count }, (_, i) => i) } : null;

/** Depois de reler a igreja, some o que já não existe. */
export function keepSeats(selection: SeatSelection | null, max: (from: string) => number): SeatSelection | null {
  if (!selection) return null;
  const limit = max(selection.from);
  const picked = selection.picked.filter((i) => i < limit);
  return picked.length ? { from: selection.from, picked } : null;
}
