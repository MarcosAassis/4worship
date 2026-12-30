import { Organization, User } from '../types';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeInviteCode(value: string): string {
  return value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

export function generateInviteCode(): string {
  let raw = '';
  for (let i = 0; i < 6; i += 1) {
    raw += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return `${raw.slice(0, 3)}-${raw.slice(3)}`;
}

export function formatInviteCode(code: string): string {
  const normalized = normalizeInviteCode(code);
  if (normalized.length === 6) {
    return `${normalized.slice(0, 3)}-${normalized.slice(3)}`;
  }
  if (normalized.length === 8) {
    return `${normalized.slice(0, 4)}-${normalized.slice(4)}`;
  }
  return normalized;
}

export function findOrganizationByCode(
  organizations: Organization[],
  code: string
): Organization | undefined {
  const needle = normalizeInviteCode(code);
  if (!needle) return undefined;
  return organizations.find((org) => normalizeInviteCode(org.inviteCode) === needle);
}

export function findMemberByEmail(users: User[], organizationId: string, email: string): User | undefined {
  const needle = email.trim().toLowerCase();
  return users.find(
    (u) => u.organizationId === organizationId && u.email.trim().toLowerCase() === needle
  );
}

export function buildInviteShareText(org: Organization, appBaseUrl: string): string {
  const link = `${appBaseUrl.replace(/\/$/, '')}/?codigo=${encodeURIComponent(normalizeInviteCode(org.inviteCode))}`;
  return [
    `Você foi convidado para o ${org.name}.`,
    ...(org.churchName?.trim() ? [org.churchName.trim()] : []),
    '',
    `Código de entrada: ${formatInviteCode(org.inviteCode)}`,
    '',
    `Entre por este link: ${link}`,
  ].join('\n');
}

export function getInviteLink(org: Organization, appBaseUrl: string): string {
  return `${appBaseUrl.replace(/\/$/, '')}/?codigo=${encodeURIComponent(normalizeInviteCode(org.inviteCode))}`;
}

/** Link do convite de responsável por igreja. Separado do link de ministério (?codigo=). */
export const churchInviteLink = (code: string, appBaseUrl: string) =>
  `${appBaseUrl.replace(/\/$/, '')}/#igreja=${encodeURIComponent(normalizeInviteCode(code))}`;

export const churchInviteText = (church: string, role: string, code: string, appBaseUrl: string) =>
  [
    `Você foi convidado para responder pela ${church} no 4worship, como ${role}.`,
    '',
    `Entre por este link: ${churchInviteLink(code, appBaseUrl)}`,
    '',
    `Se preferir, use o código do convite: ${code}`,
    'Vale uma vez, por 7 dias.',
  ].join('\n');

/**
 * Tira o convite de igreja da barra de endereço e devolve o código (vazio se não veio nenhum).
 * Vai no fragmento (#), que o navegador não manda ao servidor. O resto do endereço fica.
 */
export function takeChurchInvite(url: string): { code: string; clean: string } {
  const parsed = new URL(url);
  const found = /^#igreja=(.*)$/.exec(parsed.hash);
  const code = normalizeInviteCode(found?.[1] ?? '').slice(0, 32);
  if (found) parsed.hash = '';
  return { code, clean: parsed.pathname + parsed.search + parsed.hash };
}
