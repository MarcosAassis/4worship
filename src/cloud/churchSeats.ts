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
