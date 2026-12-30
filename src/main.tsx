import {StrictMode, Suspense, lazy} from 'react';
import {createRoot} from 'react-dom/client';
import './index.css';
import { applyTheme } from './theme';
import { SessionStore } from './services/sessionStore';
import { registerPwa } from './services/pwa';
import { installErrorReport } from './services/errorReport';
import { publicRoute } from './pages/routes';

applyTheme(SessionStore.getTheme());
registerPwa();
installErrorReport();

const cloud = Boolean(import.meta.env.VITE_SUPABASE_URL);
// Link de confirmação: página à parte, sem login. No modo de teste não há banco para ele.
const rsvpToken = () => (cloud ? /^#rsvp=([0-9a-f]{64})$/.exec(window.location.hash)?.[1] : undefined);
const token = rsvpToken();
// Convite de igreja tocado com o app já aberto: recarrega para ser lido.
window.addEventListener(
  'hashchange',
  () => (rsvpToken() !== token || window.location.hash.startsWith('#igreja=')) && window.location.reload(),
);

// Páginas abertas (planos, termos, privacidade): não carregam o app nem a sessão.
const route = publicRoute(window.location.pathname);
const PublicPage = lazy(() => import('./pages/PublicPage'));

// Com o Supabase configurado, os dados fictícios do modo local nem são carregados.
const PublicRsvp = lazy(() => import('./cloud/PublicRsvp'));
const App = cloud
  ? lazy(() => import('./cloud/CloudApp'))
  : lazy(() => import('./App.tsx'));
if (cloud) SessionStore.removePasswords();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      {token ? <PublicRsvp token={token} /> : route ? <PublicPage route={route} /> : <App />}
    </Suspense>
  </StrictMode>,
);
