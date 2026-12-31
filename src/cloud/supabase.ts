import { createClient, type AuthChangeEvent, type Session } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL ?? '';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';

/** O que precisa sobreviver à ida ao Google e à volta (mesma aba). */
export interface GoogleReturn {
  /** Escala do link que estava aberto (?eventId=). */
  eventId?: string;
  /** A ida foi para confirmar a identidade antes de excluir esta conta. */
  deleteUserId?: string;
  /** A ida foi para conectar uma conta Google a esta conta, já com a sessão aberta. */
  linkUserId?: string;
}

const GOOGLE_KEY = '4worship_google';

/** Lê uma vez a marca deixada antes de sair para o Google. Vale por 10 minutos. */
function takeGoogleReturn(): GoogleReturn | null {
  try {
    const saved = sessionStorage.getItem(GOOGLE_KEY);
    sessionStorage.removeItem(GOOGLE_KEY);
    const { at, ...rest } = JSON.parse(saved ?? 'null') ?? {};
    return Date.now() - at < 10 * 60_000 ? rest : null;
  } catch {
    return null;
  }
}

// Lido antes de criar o cliente, que consome e apaga o trecho depois do #.
const hash = new URLSearchParams(window.location.hash.slice(1));
const query = new URLSearchParams(window.location.search);
const fromUrl = (name: string) => hash.get(name) ?? query.get(name);
export const openedFromRecovery = hash.get('type') === 'recovery';
/** A página abriu com uma entrada de verdade, e não só recarregada ou após desistir no Google. */
export const openedWithLogin = hash.has('access_token');
export const googleReturn = takeGoogleReturn();
const failed = fromUrl('error_code') || fromUrl('error');
/** Voltando de "Conectar conta Google": a conta que pediu. */
export const linkReturn = failed || openedWithLogin ? googleReturn?.linkUserId : undefined;
const cancelled = fromUrl('error') === 'access_denied' && !fromUrl('error_code');
/** O Google escolhido já é a forma de entrar de outra conta. Nada é mudado sozinho. */
const GOOGLE_TAKEN =
  'Essa conta Google já pertence a outra conta do 4worship, e nada foi alterado. Para usá-la aqui: saia, toque em “Entrar com Google”, exclua aquela conta em Configurações (os dados dela são apagados), depois entre nesta e conecte.';
const unverified = 'O Google informou que este e-mail ainda não foi verificado. Verifique-o';
export const linkError = !failed
  ? null
  : !googleReturn
    ? 'Este link não vale mais. Peça um novo.'
    : googleReturn.linkUserId
      ? fromUrl('error_code') === 'identity_already_exists'
        ? GOOGLE_TAKEN
        : fromUrl('error_code') === 'provider_email_needs_verification'
          ? `${unverified} e tente conectar de novo.`
          : cancelled
            ? 'A conexão com o Google foi cancelada.'
            : 'Não foi possível conectar o Google. Tente de novo.'
      : fromUrl('error_code') === 'provider_email_needs_verification'
        ? `${unverified} ou entre com e-mail e senha.`
        : cancelled
          ? 'A entrada com o Google foi cancelada.'
          : 'Não foi possível entrar com o Google. Tente de novo.';
// Recarregar a página não repete o aviso.
if (failed && googleReturn) window.history.replaceState({}, '', window.location.pathname);

/** null quando falta a chave pública: o app avisa em vez de quebrar. */
export const supabase = key
  ? createClient(url, key, {
      auth: {
        detectSessionInUrl: (address, params) => {
          // Tira as chaves da entrada do endereço sem deixar no histórico: "Voltar" não as mostra.
          if (params.access_token) {
            window.history.replaceState(window.history.state, '', address.pathname + address.search);
          }
          return Boolean(params.access_token || params.error || params.error_description || params.error_code);
        },
      },
    })
  : null;

let googleSetting: Promise<boolean> | null = null;

/**
 * O projeto tem o login com Google ligado? Sem resposta, o botão não aparece. Também não aparece sem a
 * confirmação de e-mail: sem ela, quem cadastrasse antes o e-mail de outra pessoa continuaria na conta dela.
 */
export function googleEnabled(): Promise<boolean> {
  googleSetting ??= fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
    .then(async (response) => {
      if (!response.ok) throw new Error();
      const settings = await response.json();
      return settings.external?.google === true && settings.mailer_autoconfirm === false;
    })
    .catch(() => {
      googleSetting = null;
      return false;
    });
  return googleSetting;
}

/** Sai para o Google e volta para o endereço do app. Devolve a mensagem de erro, ou null. */
export async function startGoogle(
  keep: GoogleReturn,
  /** Para confirmar quem é: a conta esperada. */
  email?: string,
): Promise<string | null> {
  if (!navigator.onLine) return 'Sem conexão com o servidor. Confira a internet.';
  sessionStorage.setItem(GOOGLE_KEY, JSON.stringify({ ...keep, at: Date.now() }));
  const { error } = await supabase!.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
      // Sempre pergunta qual conta: aparelho compartilhado não entra sozinho na de outra pessoa.
      queryParams: { prompt: 'select_account', ...(email ? { login_hint: email } : {}) },
    },
  });
  return error ? errorMessage(error) : null;
}

/**
 * Sai para o Google e volta com ele conectado à conta aberta. Devolve a mensagem de erro, ou null.
 * O e-mail do Google pode ser outro. Quem tem senha a confirma antes (na tela; o serviço de login
 * aceita o pedido de qualquer sessão válida).
 */
export async function linkGoogle(userId: string): Promise<string | null> {
  if (!navigator.onLine) return 'Sem conexão com o servidor. Confira a internet.';
  sessionStorage.setItem(GOOGLE_KEY, JSON.stringify({ linkUserId: userId, at: Date.now() }));
  const { error } = await supabase!.auth.linkIdentity({
    provider: 'google',
    options: { redirectTo: window.location.origin, queryParams: { prompt: 'select_account' } },
  });
  if (!error) return null;
  sessionStorage.removeItem(GOOGLE_KEY);
  return errorMessage(error);
}

/** Há quanto tempo a pessoa entrou pelo Google nesta sessão: menos de 5 minutos? */
export async function recentGoogleLogin(): Promise<boolean> {
  const { data } = await supabase!.auth.getSession();
  try {
    const payload = data.session!.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { amr } = JSON.parse(atob(payload)) as { amr?: { method: string; timestamp: number }[] };
    return Boolean(amr?.some((a) => a.method === 'oauth' && Date.now() / 1000 - a.timestamp < 270));
  } catch {
    return false;
  }
}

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
export function planLimit(error: unknown): { limit: number; people: number; church?: boolean } | null {
  const { message, details } = (error ?? {}) as ApiError;
  if (message !== 'plan_limit_reached') return null;
  try {
    const { limit, people, church } = JSON.parse(details ?? '');
    return { limit, people, church };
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
    manual_linking_disabled:
      'Conectar e desconectar o Google ainda não está ligado neste app. O responsável precisa ativar “Allow manual linking” no Supabase.',
    identity_already_exists: GOOGLE_TAKEN,
    single_identity_not_deletable: 'O Google é a única forma de entrar nesta conta e não pode ser desconectado.',
  };
  if (known[code]) return known[code];
  if (message === 'plan_limit_reached') {
    const full = planLimit(error);
    const count = full ? ` (${full.people} de ${full.limit} ${full.limit === 1 ? 'pessoa' : 'pessoas'})` : '';
    if (full?.church) {
      return `As vagas da igreja para este ministério acabaram${count}. O administrador do ministério pode pedir mais em Configurações → Plano.`;
    }
    return `Limite do plano atingido${count}. O administrador pode mudar de plano em Configurações → Plano.`;
  }
  // Recusas das funções do banco (supabase/migrations).
  const refused: Record<string, string> = {
    past_date: 'A data já passou.',
    member_removed: 'Essa pessoa excluiu a conta. Escolha outra.',
    not_allowed: 'Você não tem permissão para isso.',
    member_without_account: 'Essa pessoa ainda não tem conta no app.',
    not_musician: 'Líderes e administradores já podem tudo.',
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
    invalid_name: 'Informe um nome válido.',
    invalid_code: 'Código inválido. Peça o código atualizado ao responsável pela igreja.',
    too_many_attempts: 'Muitas tentativas erradas. Espere uma hora e tente de novo.',
    already_in_church: 'Este ministério já faz parte de uma igreja.',
    church_limit: 'Você atingiu o limite de 5 igrejas por conta.',
    request_not_found: 'Esse pedido não existe mais. Atualize a tela.',
    invalid_seats: 'Informe um número de vagas, de zero para cima.',
    seats_below_people: 'O número é menor que as vagas que o ministério já usa.',
    seats_exceed_capacity: 'A soma das vagas fixas passa da capacidade da igreja.',
    invalid_note: 'O recado pode ter até 200 caracteres.',
    church_unlimited: 'A igreja não tem limite de vagas: não precisa pedir.',
    seats_changed: 'As vagas mudaram enquanto isso. Confira os números e tente de novo.',
    seats_half_moved: 'Não deu para terminar nem para voltar atrás. Confira as vagas de cada ministério.',
    invalid_role: 'Papel inválido. Atualize a tela e tente de novo.',
    last_church_admin: 'A igreja precisa de pelo menos um administrador.',
    setlist_changed:
      'A lista de músicas mudou em outro aparelho. A tela foi atualizada: confira e faça a alteração de novo.',
  };
  const reason = Object.keys(refused).find((name) => message === name);
  if (reason) return refused[reason];
  if (/last_admin/.test(message)) return 'É preciso ter pelo menos um administrador.';
  if (/organization_limit/.test(message)) return 'Você atingiu o limite de ministérios criados.';
  if (/member_without_account/.test(message)) return 'Só quem já tem conta pode ganhar esse papel.';
  if (/fetch|network/i.test(message)) return 'Sem conexão com o servidor. Confira a internet.';
  return 'Não foi possível concluir. Tente de novo.';
}
