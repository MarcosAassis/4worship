export const PAGE_TITLES = {
  '/planos': 'Recursos e planos',
  '/termos': 'Termos de uso',
  '/privacidade': 'Política de privacidade',
} as const;

export type PublicRoute = keyof typeof PAGE_TITLES;

export function publicRoute(pathname: string): PublicRoute | null {
  const path = pathname.replace(/\/+$/, '').toLowerCase();
  return path in PAGE_TITLES ? (path as PublicRoute) : null;
}
