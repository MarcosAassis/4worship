// Quem pode mexer nas músicas. O banco confere de novo: aqui é só para mostrar ou esconder botões.
import type { UserRole, WorshipEvent } from '../types';
import { hasStarted } from './dates';

export interface Permission {
  /** Cadastrar e editar músicas do repertório (não exclui). */
  songs: boolean;
  /** Montar o repertório das escalas publicadas. */
  setlist: boolean;
}

/** Por id do membro; sem linha, nada. null: o banco ainda não recebeu a migração 002800. */
export type Permissions = Record<string, Permission> | null;

interface Me {
  id: string;
  role: UserRole;
}

export const canEditSongs = (me: Me, permissions: Permissions) =>
  me.role !== 'MUSICIAN' || Boolean(permissions?.[me.id]?.songs);

/**
 * Líder e administrador sempre. Músico, só antes de o culto começar: como ministro do dia
 * (até em rascunho) ou, com a permissão, em escala publicada.
 */
export function canEditSetlist(
  event: Pick<WorshipEvent, 'status' | 'date' | 'time' | 'leaderId'>,
  me: Me,
  permissions: Permissions,
  timeZone: string,
  now?: Date,
) {
  if (me.role !== 'MUSICIAN') return true;
  if (!permissions || event.status === 'COMPLETED' || hasStarted(event, timeZone, now)) return false;
  return event.leaderId === me.id || (event.status === 'PUBLISHED' && Boolean(permissions[me.id]?.setlist));
}
