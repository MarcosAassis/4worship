// Panorama de escalas: quantas houve e como cada pessoa respondeu. Funções puras.
import type { User, WorshipEvent } from '../types';
import { byPerson, personStatus } from './roster';

export const PERIOD_OPTIONS = [
  { months: 1, label: 'Este mês' },
  { months: 3, label: '3 meses' },
  { months: 6, label: '6 meses' },
  { months: 12, label: '12 meses' },
] as const;

/** Meses inteiros: o atual e os anteriores. Datas "AAAA-MM-DD", as duas incluídas. */
export function periodRange(months: number, today: string): { from: string; to: string } {
  const [year, month] = today.split('-').map(Number);
  const iso = (date: Date) => date.toISOString().slice(0, 10);
  return {
    from: iso(new Date(Date.UTC(year, month - months, 1))),
    // Dia zero do mês seguinte: o último do atual.
    to: iso(new Date(Date.UTC(year, month, 0))),
  };
}

export interface Tally {
  /** Vezes em que foi escalado (uma por escala, mesmo com duas funções). */
  scheduled: number;
  confirmed: number;
  declined: number;
  pending: number;
  /** Faltou sem avisar; quem recusou não conta. */
  missed: number;
}

export interface PersonTally extends Tally {
  user: User;
}

export interface Panorama {
  events: number;
  totals: Tally;
  people: PersonTally[];
}

const empty = (): Tally => ({ scheduled: 0, confirmed: 0, declined: 0, pending: 0, missed: 0 });

/**
 * Só escalas publicadas ou concluídas do período: rascunho não conta. `team` é quem aparece na lista,
 * mesmo sem escala; o total geral conta também quem já saiu do grupo.
 */
export function panorama(events: WorshipEvent[], team: User[], range: { from: string; to: string }): Panorama {
  const inside = events.filter((e) => e.status !== 'DRAFT' && e.date >= range.from && e.date <= range.to);
  const totals = empty();
  const byUser = new Map<string, Tally>();
  for (const event of inside) {
    for (const lines of byPerson(event.members)) {
      const status = personStatus(lines);
      const missed = status !== 'DECLINED' && lines.some((m) => m.noShowAt);
      const own = byUser.get(lines[0].userId) ?? empty();
      byUser.set(lines[0].userId, own);
      for (const tally of [totals, own]) {
        tally.scheduled += 1;
        if (status === 'CONFIRMED') tally.confirmed += 1;
        else if (status === 'DECLINED') tally.declined += 1;
        else tally.pending += 1;
        if (missed) tally.missed += 1;
      }
    }
  }
  return { events: inside.length, totals, people: team.map((user) => ({ user, ...(byUser.get(user.id) ?? empty()) })) };
}

export const PEOPLE_ORDERS = [
  { id: 'most', label: 'Mais escalados' },
  { id: 'least', label: 'Menos escalados' },
  { id: 'declined', label: 'Mais recusas' },
  { id: 'missed', label: 'Mais faltas' },
  { id: 'name', label: 'Nome (A a Z)' },
] as const;
export type PeopleOrder = (typeof PEOPLE_ORDERS)[number]['id'];

export function sortPeople(people: PersonTally[], order: PeopleOrder): PersonTally[] {
  const key: Record<PeopleOrder, (p: PersonTally) => number> = {
    most: (p) => -p.scheduled,
    least: (p) => p.scheduled,
    declined: (p) => -p.declined,
    missed: (p) => -p.missed,
    name: () => 0,
  };
  return [...people].sort((a, b) => key[order](a) - key[order](b) || a.user.name.localeCompare(b.user.name, 'pt-BR'));
}
