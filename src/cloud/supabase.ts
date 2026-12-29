import { createClient, type AuthChangeEvent, type Session } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL ?? '';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';

// Lido antes de criar o cliente, que consome e apaga o trecho depois do #.
const hash = new URLSearchParams(window.location.hash.slice(1));
export const openedFromRecovery = hash.get('type') === 'recovery';
export const linkError = hash.get('error_code') || hash.get('error')
  ? 'Este link não vale mais. Peça um novo.'
  : null;

/** null quando falta a chave pública: o app avisa em vez de quebrar. */
export const supabase = key ? createClient(url, key) : null;

type Listener = (event: AuthChangeEvent, session: Session | null) => void;

export function onAuth(listener: Listener): () => void {
  const { data } = supabase!.auth.onAuthStateChange(listener);
  return () => data.subscription.unsubscribe();
}

/** A biblioteca apaga a sessão guardada quando ela deixa de valer. */
export const hasStoredSession = () => Object.keys(localStorage).some((name) => /^sb-.+-auth-token$/.test(name));

interface ApiError {
  code?: string;
  message?: string;
  details?: string;
}

/** Recusa por limite de pessoas do plano, com os números que o banco manda. */
export function planLimit(error: unknown): { limit: number; people: number } | null {
  const { message, details } = (error ?? {}) as ApiError;
  if (message !== 'plan_limit_reached') return null;
  try {
    const { limit, people } = JSON.parse(details ?? '');
    return { limit, people };
  } catch {
    return null;
  }
}

/**
 * Conta excluída em outro aparelho: o token ainda vale por um tempo, mas o login não a conhece mais.
 * Encerra a sessão daqui. Sem internet (sem status), nada muda.
 */
export async function endIfDeleted(): Promise<boolean> {
  const { error } = await supabase!.auth.getUser();
  if (!error || ![401, 403, 404].includes(error.status ?? 0)) return false;
  await supabase!.auth.signOut({ scope: 'local' });
  return true;
}

/** Mensagem em português para erros do banco e do login. */
export function errorMessage(error: unknown): string {
  const { code = '', message = '' } = (error ?? {}) as ApiError;
  const known: Record<string, string> = {
    '42501': 'Você não tem permissão para isso.',
    '23505': 'Esse registro já existe.',
    '23514': 'Algum campo está fora do limite permitido.',
    not_saved: 'O banco não aceitou a alteração.',
    invalid_credentials: 'E-mail ou senha incorretos.',
    email_not_confirmed: 'Confirme seu e-mail antes de entrar.',
    user_already_exists: 'Este e-mail já tem conta. Entre com a senha.',
    weak_password: 'Use uma senha com pelo menos 8 caracteres.',
    same_password: 'A nova senha precisa ser diferente da atual.',
    over_email_send_rate_limit: 'Muitos e-mails seguidos. Espere alguns minutos e tente de novo.',
    over_request_rate_limit: 'Muitas tentativas. Espere alguns minutos.',
  };
  if (known[code]) return known[code];
  if (message === 'plan_limit_reached') {
    const full = planLimit(error);
    const count = full ? ` (${full.people} de ${full.limit} pessoas)` : '';
    return `Limite do plano atingido${count}. O administrador pode mudar de plano em Configurações → Plano.`;
  }
  // Recusas das funções do banco (supabase/migrations).
  const refused: Record<string, string> = {
    past_date: 'A data já passou.',
    member_removed: 'Essa pessoa excluiu a conta. Escolha outra.',
    name_mismatch: 'O nome digitado não confere.',
    event_started: 'O culto já começou: a resposta não pode mais ser alterada. Fale com a liderança.',
    future_date: 'A falta só pode ser registrada no dia do culto ou depois.',
    period_closed: 'O período dessa data está fechado. Fale com a liderança.',
    not_published: 'A escala não está publicada.',
    already_declined: 'A pessoa avisou que não iria, então não conta como falta.',
    already_requested: 'Já existe um pedido de substituição em aberto.',
    already_scheduled: 'Essa pessoa já está escalada nessa função.',
    invalid_substitute: 'Escolha outra pessoa da equipe, que já tenha conta.',
    invalid_status: 'O pedido mudou. Atualize a tela.',
    roster_changed: 'A escala mudou. Cancele este pedido.',
    invalid_time_zone: 'Fuso horário inválido.',
    setlist_changed:
      'A lista de músicas mudou em outro aparelho. A tela foi atualizada: confira e faça a alteração de novo.',
  };
  const reason = Object.keys(refused).find((name) => message === name);
  if (reason) return refused[reason];
  if (/last_admin/.test(message)) return 'O ministério precisa de pelo menos um administrador.';
  if (/organization_limit/.test(message)) return 'Você atingiu o limite de ministérios criados.';
  if (/member_without_account/.test(message)) return 'Só quem já tem conta pode ganhar esse papel.';
  if (/fetch|network/i.test(message)) return 'Sem conexão com o servidor. Confira a internet.';
  return 'Não foi possível concluir. Tente de novo.';
}
