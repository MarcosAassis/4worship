import webpush from 'web-push';

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
  secret: string;
}

/** 'gone': o aparelho não existe mais e deve sair do cadastro. */
export type PushOutcome = 'sent' | 'gone' | 'failed';
export type PushSender = (target: PushTarget, payload: string, config: PushConfig) => Promise<PushOutcome>;

// Mesma lista do banco: o servidor não faz pedidos para um endereço qualquer.
const PUSH_HOSTS =
  /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)\//;

export const isPushEndpoint = (endpoint: string) => PUSH_HOSTS.test(endpoint);

/** null = notificações desligadas (variável faltando ou inválida). */
export function pushConfig(): PushConfig | null {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const secret = (process.env.PUSH_SERVER_SECRET || '').trim();
  const subject = (process.env.VAPID_SUBJECT || process.env.FRONTEND_URL || '').trim();
  if (!publicKey || !privateKey || secret.length < 32 || !/^(mailto:|https:)/.test(subject)) return null;
  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
  } catch {
    console.error('[push] chaves VAPID inválidas; notificações desligadas');
    return null;
  }
  return { publicKey, privateKey, subject, secret };
}

export const sendWebPush: PushSender = async (target, payload, config) => {
  try {
    await webpush.sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      payload,
      {
        TTL: 24 * 60 * 60,
        timeout: 10_000,
        vapidDetails: { subject: config.subject, publicKey: config.publicKey, privateKey: config.privateKey },
      },
    );
    return 'sent';
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    return status === 404 || status === 410 ? 'gone' : 'failed';
  }
};
