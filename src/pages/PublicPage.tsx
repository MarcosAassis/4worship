// Páginas abertas, sem login: /planos, /termos e /privacidade.
import React, { useEffect } from 'react';
import { CONTACT_EMAIL, SELLER_NAME } from '../config/legal';
import logo from '../assets/4worship-horizontal-clara.svg';
import logoDark from '../assets/4worship-horizontal-escura.svg';
import { Plans } from './Plans';
import { Privacy } from './Privacy';
import { Terms } from './Terms';
import { PAGE_TITLES, type PublicRoute } from './routes';

const PAGES: Record<PublicRoute, React.FC> = { '/planos': Plans, '/termos': Terms, '/privacidade': Privacy };

export default function PublicPage({ route }: { route: PublicRoute }) {
  const Content = PAGES[route];
  useEffect(() => {
    document.title = `${PAGE_TITLES[route]} · 4worship`;
  }, [route]);

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <a href="/" aria-label="4worship: início">
            <img src={logo} alt="4worship" width={119} height={36} className="h-9 w-auto dark:hidden" />
            <img src={logoDark} alt="4worship" width={119} height={36} className="hidden h-9 w-auto dark:block" />
          </a>
          <a href="/" className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700">
            Entrar no app
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        <Content />
      </main>

      <footer className="border-t border-slate-200">
        <div className="mx-auto max-w-3xl space-y-2 px-4 py-6 text-xs text-slate-500">
          <nav className="flex flex-wrap gap-x-4 gap-y-2 font-semibold">
            {(Object.keys(PAGES) as PublicRoute[]).map((path) => (
              <a key={path} href={path} aria-current={path === route ? 'page' : undefined} className="underline">
                {PAGE_TITLES[path]}
              </a>
            ))}
          </nav>
          <p>
            {SELLER_NAME} · Contato:{' '}
            <a className="break-all underline" href={`mailto:${CONTACT_EMAIL}`}>
              {CONTACT_EMAIL}
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
