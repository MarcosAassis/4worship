import type { ScheduleMember, SetlistSong, User, WorshipEvent } from '../types';

export interface ListDiff<T> {
  added: T[];
  removed: T[];
  changed: { id: string; patch: Record<string, unknown> }[];
}

function diffList<T extends { id: string }>(
  prev: T[],
  next: T[],
  columns: (item: T) => Record<string, unknown>,
): ListDiff<T> {
  const before = new Map(prev.map((item) => [item.id, item]));
  const after = new Set(next.map((item) => item.id));
  const changed: ListDiff<T>['changed'] = [];
  for (const item of next) {
    const old = before.get(item.id);
    if (!old) continue;
    const patch = changedColumns(columns(old), columns(item));
    if (patch) changed.push({ id: item.id, patch });
  }
  return {
    added: next.filter((item) => !before.has(item.id)),
    removed: prev.filter((item) => !after.has(item.id)),
    changed,
  };
}

/** Só as colunas que mudaram, para não desfazer o que outra pessoa gravou. */
export function changedColumns(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};
  for (const [column, value] of Object.entries(next)) {
    if (value !== undefined && JSON.stringify(value) !== JSON.stringify(prev[column])) patch[column] = value;
  }
  return Object.keys(patch).length ? patch : null;
}

/** Campo obrigatório apagado pela metade (undefined) não é gravado. */
export function eventColumns(event: WorshipEvent): Record<string, unknown> {
  return {
    title: event.title.trim() || undefined,
    description: event.description || null,
    date: event.date || undefined,
    time: event.time || undefined,
    end_time: event.endTime || null,
    location: event.location,
    leader_member_id: event.leaderId || null,
    leader_name: event.leaderName,
    status: event.status,
    general_notes: event.generalNotes || null,
    // Sem valor (banco sem a coluna ou ministério que não é de dança) não vai na gravação.
    ...(event.purpose && { purpose: event.purpose }),
    // Ausente (banco sem a 001600) não vai. Sem o dia, não há ensaio: os três ficam vazios.
    ...([event.rehearsalDate, event.rehearsalTime, event.rehearsalLocation].some((v) => v !== undefined) && {
      rehearsal_date: event.rehearsalDate || null,
      rehearsal_time: (event.rehearsalDate && event.rehearsalTime) || null,
      rehearsal_location: (event.rehearsalDate && event.rehearsalLocation?.trim()) || null,
    }),
  };
}

/** Ensaio marcado, alterado ou cancelado numa escala que já estava publicada. */
export function rehearsalChanged(prev: WorshipEvent, next: WorshipEvent): boolean {
  if (prev.status !== 'PUBLISHED' || next.status !== 'PUBLISHED') return false;
  const before = eventColumns(prev);
  const after = eventColumns(next);
  return ['rehearsal_date', 'rehearsal_time', 'rehearsal_location'].some(
    (column) => (before[column] ?? null) !== (after[column] ?? null),
  );
}

export function rosterColumns(member: ScheduleMember): Record<string, unknown> {
  return {
    instrument: member.instrument,
    status: member.status,
    decline_reason: member.declineReason || null,
    notified_at: member.notifiedAt || null,
    responded_at: member.respondedAt || null,
  };
}

export function setlistColumns(item: SetlistSong): Record<string, unknown> {
  return {
    assigned_key: item.assignedKey,
    lead_singer_member_id: item.leadSingerId || null,
    position: item.order,
    custom_notes: item.customNotes || null,
  };
}

export function diffEvent(prev: WorshipEvent, next: WorshipEvent) {
  return {
    event: changedColumns(eventColumns(prev), eventColumns(next)),
    members: diffList(prev.members, next.members, rosterColumns),
    setlist: diffList(prev.setlist, next.setlist, setlistColumns),
  };
}

/**
 * Quando entra, sai ou muda de lugar uma música: o que mandar para a função save_setlist.
 * null quando a lista é a mesma e só os campos mudaram.
 */
export function setlistOrderChange(prev: WorshipEvent, next: WorshipEvent) {
  const expected = prev.setlist.map((item) => item.id);
  const order = next.setlist.map((item) => item.id);
  if (expected.join() === order.join()) return null;
  const before = new Set(expected);
  return {
    expected,
    order,
    added: next.setlist
      .filter((item) => !before.has(item.id))
      .map((item) => {
        const { position: _position, ...columns } = setlistColumns(item);
        return { id: item.id, song_id: item.songId, ...columns };
      }),
  };
}

export function diffMember(prev: User, next: User) {
  const profile = changedColumns(
    { name: prev.name, phone: prev.phone || null, instruments: prev.instruments },
    { name: next.name, phone: next.phone || null, instruments: next.instruments },
  );
  const oldDays = new Map(prev.weeklyAvailability.map((slot) => [slot.day, slot]));
  return {
    profile,
    days: next.weeklyAvailability.filter((slot) => {
      const old = oldDays.get(slot.day);
      return !old || old.available !== slot.available || old.notes !== slot.notes;
    }),
    blocked: next.blockedDates.filter((date) => !prev.blockedDates.includes(date)),
    unblocked: prev.blockedDates.filter((date) => !next.blockedDates.includes(date)),
  };
}
