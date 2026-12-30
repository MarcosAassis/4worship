// Planos e assinatura. A situação vem do banco; o pagamento acontece no Stripe, pelo servidor.
import type { PeriodId } from '../config/legal';
import { apiUrl } from '../services/apiBase';
import { supabase } from './supabase';

export type PlanId = 'free' | 'up_to_25' | 'unlimited';

export interface Subscription {
  status: string;
  plan: PlanId | null;
  /** Ausente enquanto o banco não tiver a migração 000800. */
  period?: PeriodId | null;
  trial_end: string | null;
  current_period_end: string | null;
  cancel_at: string | null;
}

export interface BillingStatus {
  enforced: boolean;
  plan: PlanId;
  /** null = sem limite. */
  limit: number | null;
  people: number;
  exempt_until: string | null;
  can_manage_billing: boolean;
  /** Só o administrador recebe estes três. */
  trial_available?: boolean;
  /** A assinatura é paga por quem está vendo: só essa pessoa abre o portal. */
  is_payer?: boolean;
  /** Quem pagava deixou de ser administrador (ou excluiu a conta). */
  payer_left?: boolean;
  payer_name?: string | null;
  subscription?: Subscription | null;
  // Os três abaixo só existem com a migração 002300.
  /** Igreja do ministério. "seats" é o número fixo dele; null = divide as vagas livres. */
  church?: { id: string; name: string; seats: number | null; capacity: number | null; used?: number } | null;
  /** De onde vem o limite: do próprio ministério, da igreja, ou do prazo depois de a igreja ser desfeita. */
  limit_source?: 'own' | 'church' | 'grace';
  grace_until?: string | null;
}

/** Situações em que a assinatura ainda cobra ou pode voltar a cobrar. */
const ALIVE = ['trialing', 'active', 'past_due', 'unpaid', 'paused'];
export const isAlive = (status: BillingStatus | null) => ALIVE.includes(status?.subscription?.status ?? '');
/** Há renovação marcada: se quem paga deixar o papel, ela é cancelada. */
export const renews = (status: BillingStatus | null) => isAlive(status) && !status!.subscription!.cancel_at;

export const RENEWAL_WARNING =
  'A renovação da assinatura será cancelada: o plano vale só até o fim do período já pago.';

/** Dentro de uma igreja a assinatura própria segue cobrando. null quando não há renovação marcada. */
export function churchSubscriptionNotice(status: BillingStatus | null): string | null {
  if (!renews(status)) return null;
  const who = status!.is_payer ? 'você pode cancelar' : `${status!.payer_name || 'quem paga'} pode cancelar`;
  return `A assinatura deste ministério continua sendo cobrada: ${who} em Plano → Gerenciar assinatura.`;
}

/** null enquanto o banco não tiver os planos (migração não rodada) ou se a leitura falhar. */
export async function loadBilling(organizationId: string): Promise<BillingStatus | null> {
  const { data, error } = await supabase!.rpc('billing_status', { p_organization_id: organizationId });
  return error || !data ? null : (data as BillingStatus);
}

/** Abre o pagamento ou o portal: devolve o endereço do Stripe, ou a mensagem de erro. */
export async function openBilling(
  path: 'checkout' | 'portal',
  body: { organizationId: string; plan?: PlanId; period?: PeriodId },
): Promise<{ url?: string; firstChargeAt?: number | null; error?: string; code?: string }> {
  try {
    const token = (await supabase!.auth.getSession()).data.session?.access_token;
    const response = await fetch(apiUrl(`/api/billing/${path}`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (response.ok && data?.url) return { url: data.url, firstChargeAt: data.firstChargeAt };
    return { error: data?.message || 'O servidor de pagamento não respondeu. Tente de novo.', code: data?.error };
  } catch {
    return { error: 'Não foi possível falar com o servidor. Confira sua conexão.' };
  }
}

/**
 * Depois de apagar o ministério ou a conta, ou de rebaixar, remover ou sair: o servidor acerta o Stripe
 * na hora. Se falhar, ele tenta sozinho depois.
 */
export function syncBilling(): void {
  void fetch(apiUrl('/api/billing/sync'), { method: 'POST', keepalive: true }).catch(() => undefined);
}

export type BillingReturn = 'success' | 'cancel' | 'portal';

/** Volta do Stripe (/?billing=...). Lido uma vez e tirado do endereço. */
export function takeBillingReturn(): BillingReturn | null {
  const url = new URL(window.location.href);
  const value = url.searchParams.get('billing');
  if (value !== 'success' && value !== 'cancel' && value !== 'portal') return null;
  url.searchParams.delete('billing');
  window.history.replaceState({}, '', url.pathname + url.search + url.hash);
  return value;
}
