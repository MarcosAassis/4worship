// Manda ao banco os erros não tratados: só mensagem, pilha e caminho da página.
// Sem a biblioteca do banco, e sem nunca relatar a própria falha.

declare const __APP_VERSION__: string;

const URL_BASE = import.meta.env.VITE_SUPABASE_URL ?? '';
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
const MAX_PER_PAGE = 5;

let accessToken: string | undefined;
const sent = new Set<string>();

/** Com o login, o limite de registros é o da conta. O banco não guarda quem foi. */
export const setErrorReportToken = (token: string | undefined) => {
  accessToken = token;
};

function report(error: unknown, fallback: string, source: string) {
  try {
    const known = error as { message?: unknown; stack?: unknown } | null;
    const message = String(known?.message ?? (typeof error === 'string' ? error : fallback)).slice(0, 500);
    // Erros de extensões e de outros sites chegam sem detalhe nenhum.
    if (!message || message === 'Script error.' || message.startsWith('ResizeObserver loop')) return;
    if (sent.size >= MAX_PER_PAGE || sent.has(message)) return;
    sent.add(message);
    const stack = typeof known?.stack === 'string' ? known.stack.slice(0, 2000) : null;
    void fetch(`${URL_BASE}/rest/v1/rpc/log_error`, {
      method: 'POST',
      headers: {
        apikey: KEY,
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({
        p_message: message,
        p_stack: stack,
        p_path: window.location.pathname,
        p_app_version: __APP_VERSION__ || null,
        p_source: source,
      }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // O registro nunca pode causar outro erro.
  }
}

export function installErrorReport() {
  if (!URL_BASE || !KEY) return;
  window.addEventListener('error', (event) => report(event.error, event.message, 'window.error'));
  window.addEventListener('unhandledrejection', (event) =>
    report(event.reason, 'Promessa rejeitada sem mensagem', 'unhandledrejection'),
  );
}
