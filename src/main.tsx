import {StrictMode, Suspense, lazy} from 'react';
import {createRoot} from 'react-dom/client';
import './index.css';
import { applyTheme } from './theme';
import { SessionStore } from './services/sessionStore';

applyTheme(SessionStore.getTheme());

// Com o Supabase configurado, os dados fictícios do modo local nem são carregados.
const App = import.meta.env.VITE_SUPABASE_URL
  ? lazy(() => import('./cloud/CloudApp'))
  : lazy(() => import('./App.tsx'));
if (import.meta.env.VITE_SUPABASE_URL) SessionStore.removePasswords();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <App />
    </Suspense>
  </StrictMode>,
);
