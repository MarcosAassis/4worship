import type { IncomingMessage } from 'node:http';
import { Resend } from 'resend';

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
}

export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
  isSimulated?: boolean;
  code?: 'email_disabled';
  message?: string;
}

/**
 * - live: envia pelo Resend
 * - simulated: modo de teste, nada sai
 * - disabled: o servidor recusa o envio
 */
export type EmailSendingMode = 'live' | 'simulated' | 'disabled';

const EMAIL_DISABLED_MESSAGE =
  'Este tipo de envio está desativado neste servidor.';

export function emailDisabledResult(): SendEmailResult {
  return {
    success: false,
    code: 'email_disabled',
    error: EMAIL_DISABLED_MESSAGE,
    message: EMAIL_DISABLED_MESSAGE,
    isSimulated: false,
  };
}

const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOCAL_HOST_RE = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

const PROXY_HEADERS = [
  'forwarded',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-real-ip',
];

/** Verdadeiro só para pedidos feitos direto da própria máquina, sem proxy ou túnel. */
export function isLocalRequest(req: IncomingMessage): boolean {
  return (
    LOOPBACK_ADDRESSES.has(req.socket.remoteAddress ?? '') &&
    LOCAL_HOST_RE.test(req.headers.host ?? '') &&
    PROXY_HEADERS.every((name) => req.headers[name] === undefined)
  );
}

/**
 * Rota antiga, sem login: em produção fica sempre desativada. Em desenvolvimento, uma
 * chave real só pode ser usada por quem está na própria máquina.
 */
export function emailSendingMode(req: IncomingMessage): EmailSendingMode {
  if (process.env.NODE_ENV === 'production') return 'disabled';
  if (!isResendConfigured()) return 'simulated';
  return isLocalRequest(req) ? 'live' : 'disabled';
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isResendConfigured(): boolean {
  const key = process.env.RESEND_API_KEY || '';
  return key.startsWith('re_');
}

export function resendFromEmail(): string {
  return process.env.RESEND_FROM_EMAIL || '4worship <onboarding@resend.dev>';
}

/** authorized: só as rotas que conferiram o login de líder/admin e montaram o conteúdo. */
export async function sendTransactionalEmail(
  input: SendEmailInput,
  options: { authorized?: boolean } = {},
): Promise<SendEmailResult> {
  // Segunda barreira, caso esta função passe a ser chamada fora da rota HTTP.
  if (process.env.NODE_ENV === 'production' && !options.authorized) return emailDisabledResult();

  const to = input.to.trim();
  const subject = input.subject.trim();
  const html = input.html.trim();

  if (!EMAIL_RE.test(to)) {
    return { success: false, error: 'E-mail de destino inválido.' };
  }
  if (!subject || subject.length > 200) {
    return { success: false, error: 'Assunto inválido.' };
  }
  if (!html || html.length > 400_000) {
    return { success: false, error: 'Conteúdo do e-mail inválido.' };
  }

  if (!isResendConfigured()) {
    return {
      success: true,
      messageId: `sim_${Date.now().toString(36)}`,
      isSimulated: true,
    };
  }

  const resend = new Resend(process.env.RESEND_API_KEY);
  const { data, error } = await resend.emails.send({
    from: resendFromEmail(),
    to: [to],
    subject,
    html,
  });

  if (error) {
    return { success: false, error: error.message };
  }

  return {
    success: true,
    messageId: data?.id,
    isSimulated: false,
  };
}
