// Rotas do servidor que usam o login: notificações.
import { apiUrl } from '../services/apiBase';
import { supabase } from './supabase';

async function post(path: string, body: unknown, login = true) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (login) {
    const token = (await supabase!.auth.getSession()).data.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(apiUrl(path), { method: 'POST', headers, body: JSON.stringify(body) });
  const data = await response.json().catch(() => null);
  return { ok: response.ok && data !== null, data };
}

export type NotifyKind =
  | 'event_published'
  | 'rsvp_declined'
  | 'substitution_requested'
  | 'substitution_accepted'
  | 'substitution_decided'
  | 'function_changed'
  | 'rehearsal_changed'
  | 'notice_published';

/** Quantos aparelhos receberam. Nunca interrompe quem chamou: push é um extra. */
export async function notify(kind: NotifyKind, id: string): Promise<number> {
  try {
    const { ok, data } = await post('/api/push/notify', { kind, id });
    return ok ? Number(data.sent) || 0 : 0;
  } catch {
    return 0;
  }
}

const rehearsalTimers = new Map<string, ReturnType<typeof setTimeout>>();

/** Espera parar de editar (dia, depois horário, local) para sair um aviso só. */
export function notifyRehearsal(eventId: string, wait = 45_000): void {
  clearTimeout(rehearsalTimers.get(eventId));
  rehearsalTimers.set(
    eventId,
    setTimeout(() => {
      rehearsalTimers.delete(eventId);
      void notify('rehearsal_changed', eventId);
    }, wait),
  );
}
