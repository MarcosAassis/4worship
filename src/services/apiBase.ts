// Fora do Vite (testes) import.meta.env não existe.
const raw = import.meta.env ? (import.meta.env.VITE_API_URL as string | undefined) || '' : '';

export const API_BASE = raw.replace(/\/$/, '');

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${normalized}`;
}
