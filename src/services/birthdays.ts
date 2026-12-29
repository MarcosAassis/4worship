// Aniversários: só dia e mês. Funções puras.
import type { Birthday, User } from '../types';

export const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/** Sem o ano, fevereiro tem 29 dias. */
export const daysInMonth = (month: number) => (month === 2 ? 29 : [4, 6, 9, 11].includes(month) ? 30 : 31);

export const birthdayLabel = ({ day, month }: Birthday) => `${day} de ${MONTHS[month - 1]}`;

/** Quem faz aniversário no mês (1 a 12), por dia e nome. */
export const birthdaysIn = (users: User[], month: number) =>
  users
    .filter((u): u is User & { birthday: Birthday } => !u.removedAt && u.birthday?.month === month)
    .sort((a, b) => a.birthday.day - b.birthday.day || a.name.localeCompare(b.name, 'pt-BR'));

/** Dia e mês curto, para a ficha: "12 mar". */
export const birthdayShort = ({ day, month }: Birthday) => `${day} ${MONTHS[month - 1].slice(0, 3)}`;
