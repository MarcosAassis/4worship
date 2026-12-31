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
 * Líder, administrador e o ministro do dia daquele culto, a qualquer hora. Músico com a permissão,
 * só em escala publicada e antes de o culto começar.
 */
export function canEditSetlist(
  event: Pick<WorshipEvent, 'status' | 'date' | 'time' | 'leaderId'>,
  me: Me,
  permissions: Permissions,
  timeZone: string,
  now?: Date,
) {
  if (me.role !== 'MUSICIAN') return true;
  if (!permissions) return false;
  if (event.leaderId === me.id) return true;
  return event.status === 'PUBLISHED' && !hasStarted(event, timeZone, now) && Boolean(permissions[me.id]?.setlist);
}
