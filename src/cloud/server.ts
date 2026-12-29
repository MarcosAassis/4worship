// Rotas do servidor que usam o login: convites e notificações.
import { apiUrl } from '../services/apiBase';
import { supabase } from './supabase';

export interface InviteResult {
  eventMemberId: string;
  status: 'SENT' | 'SIMULATED' | 'FAILED' | 'SKIPPED';
  error?: string;
}

export type InviteOutcome = { ok: true; results: InviteResult[] } | { ok: false; message: string };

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

export async function sendInvites(eventId: string, eventMemberIds: string[]): Promise<InviteOutcome> {
  const results: InviteResult[] = [];
  try {
    // O servidor aceita até 60 por pedido.
    for (let i = 0; i < eventMemberIds.length; i += 60) {
      const { ok, data } = await post('/api/email/invites', { eventId, eventMemberIds: eventMemberIds.slice(i, i + 60) });
      if (!ok) {
        const message = data?.message || 'O servidor de e-mail não respondeu.';
        return results.length
          ? { ok: false, message: `${message} Parte dos convites pode ter saído.` }
          : { ok: false, message };
      }
      results.push(...data.results);
    }
    return { ok: true, results };
  } catch {
    return { ok: false, message: 'Não foi possível falar com o servidor. Confira sua conexão.' };
  }
}

export async function sendTestEmail(organizationId: string): Promise<string> {
  try {
    const { data } = await post('/api/email/test', { organizationId });
    if (data?.status === 'SENT') return 'E-mail de teste enviado para o seu endereço.';
    if (data?.status === 'SIMULATED') return 'Modo teste: o envio foi simulado e nenhum e-mail saiu.';
    return data?.message || 'O e-mail de teste não saiu.';
  } catch {
    return 'Não foi possível falar com o servidor.';
  }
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
