// Avisos, aniversários, foto e atalhos do grupo: os dados e as gravações de cada modo (nuvem e local).
import { createContext } from 'react';
import type { Birthday, Notice, User } from '../types';

export interface GroupData {
  me: User;
  /** Sem quem excluiu a conta. */
  team: User[];
  today: string;
  canManage: boolean;
  isAdmin: boolean;
  /** Falso quando o banco ainda não recebeu a migração 001300: avisos, aniversários e fotos somem. */
  extras: boolean;
  notices: Notice[];
  publishNotice: (body: string) => Promise<boolean>;
  deleteNotice: (id: string) => Promise<boolean>;
  /** null apaga. */
  saveBirthday: (user: User, birthday: Birthday | null) => Promise<boolean>;
  savePhoto: (user: User, photo: Blob | null) => Promise<boolean>;
  updateMember: (user: User) => void | Promise<boolean>;
  unavailability?: { withReason?: boolean; isLocked?: (date: string) => boolean };
}

export const Group = createContext<GroupData | null>(null);
