// Rotas que exigem login: convites por e-mail e notificações.
import { Request, Response, Router } from 'express';
import { originAllowed } from './cors';
import { clientIp, consumeRateLimit } from './rateLimit';
import {
  emailSendingMode,
  isResendConfigured,
  sendTransactionalEmail,
  type EmailSendingMode,
  type SendEmailInput,
  type SendEmailResult,
} from './services/email';
import { inviteHtml, inviteSubject } from './services/inviteEmail';
import { ministryType, usesSongs, isPresentation, say } from '../../src/services/ministry';
import {
  isPushEndpoint,
  pushConfig,
  sendWebPush,
  type PushConfig,
  type PushSender,
  type PushTarget,
} from './services/push';
import { supabaseConfig, supabaseFetch, verifyUser, type SupabaseConfig } from './services/supabaseUser';

export interface Senders {
  email: (input: SendEmailInput) => Promise<SendEmailResult>;
  push: PushSender;
}

export const defaultSenders: Senders = {
  email: (input) => sendTransactionalEmail(input, { authorized: true }),
  push: sendWebPush,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LINK_TOKEN = /^[0-9a-f]{64}$/;
const PUSH_KINDS = [
  'event_published',
  'rsvp_declined',
  'substitution_requested',
  'substitution_accepted',
  'substitution_decided',
  'function_changed',
  'rehearsal_changed',
  'notice_published',
];
/** Avisos com função própria no banco (arquivo 001700). */
const PUSH_RPC: Record<string, string> = { rehearsal_changed: 'push_rehearsal', notice_published: 'push_notice' };

// Pedir e cancelar gera um id novo a cada vez: o limite é por pessoa e tipo (15 min).
const SUBSTITUTION_LIMITS: Record<string, number> = {
  substitution_requested: 3,
  substitution_accepted: 5,
  substitution_decided: 20,
  notice_published: 10,
};

const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

/** Endereço do site usado nos links. Nunca vem do pedido. */
function siteUrl(): string | null {
  const configured = (process.env.FRONTEND_URL || '').trim().replace(/\/$/, '');
  if (configured) return configured;
  return process.env.NODE_ENV === 'production' ? null : 'http://localhost:3000';
}

export function accountEmailMode(req: Request): EmailSendingMode {
  if (!supabaseConfig() || !siteUrl()) return 'disabled';
  if (process.env.NODE_ENV === 'production') return isResendConfigured() ? 'live' : 'disabled';
  return emailSendingMode(req);
}

// Teto do servidor inteiro, além dos limites do banco. Cada conta e cada igreja
// pode usar no máximo uma fatia dele. Só conta e-mail que sai de verdade.
let day = '';
const used = new Map<string, number>();

export function resetDailyQuota(): void {
  day = '';
  used.clear();
}

function quota(userId: string, organizationId: string) {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) {
    used.clear();
    day = today;
  }
  const total = Number(process.env.EMAIL_DAILY_LIMIT) || 500;
  const share = Math.max(1, Math.floor(total / 5));
  const slots: [string, number][] = [['total', total], [`u:${userId}`, share], [`o:${organizationId}`, share]];
  const add = (n: number) => slots.forEach(([key]) => used.set(key, Math.max(0, (used.get(key) ?? 0) + n)));
  return {
    hasRoom: () => slots.every(([key, limit]) => (used.get(key) ?? 0) < limit),
    take: () => add(1),
    refund: () => add(-1),
  };
}

export function fail(res: Response, status: number, error: string, message: string) {
  res.status(status).json({ success: false, error, message });
}

export interface Session {
  config: SupabaseConfig;
  token: string;
  userId: string;
}

/** Confere origem, limite e login. Responde e devolve null quando recusa. */
export async function session(req: Request, res: Response): Promise<Session | null> {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  if (origin && !originAllowed(origin)) {
    fail(res, 403, 'forbidden_origin', 'Origem não autorizada.');
    return null;
  }
  if (!consumeRateLimit(`auth:${clientIp(req)}`, 120)) {
    fail(res, 429, 'rate_limited', 'Muitos pedidos. Aguarde alguns minutos.');
    return null;
  }
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(req.headers.authorization ?? '')?.[1];
  const config = supabaseConfig();
  if (!config) {
    fail(res, 503, 'not_configured', 'O servidor não está ligado ao banco.');
    return null;
  }
  const user = token ? await verifyUser(config, token) : null;
  if (!token || !user) {
    fail(res, 401, 'not_authenticated', 'Entre na sua conta.');
    return null;
  }
  return { config, token, userId: user.id };
}

async function canManage({ config, token, userId }: Session, organizationId: string): Promise<boolean> {
  const response = await supabaseFetch<{ role: string }[]>(
    config,
    token,
    `/rest/v1/members?select=role&organization_id=eq.${organizationId}&user_id=eq.${userId}`,
  );
  const role = response.ok ? response.data[0]?.role : undefined;
  return role === 'ADMIN' || role === 'TEAM_LEADER';
}

async function reserve({ config, token }: Session, organizationId: string, eventMemberId?: string) {
  const response = await supabaseFetch<{ ok: boolean; error?: string; email: string; name: string }>(
    config,
    token,
    '/rest/v1/rpc/reserve_email',
    { method: 'POST', body: { p_organization_id: organizationId, p_event_member_id: eventMemberId ?? null } },
  );
  return response.ok ? response.data : { ok: false as const, error: 'not_allowed', email: '', name: '' };
}

type SendStatus = 'SENT' | 'SIMULATED' | 'FAILED' | 'SKIPPED';

/** null = o teto do servidor acabou. A vaga é tomada antes e devolvida se nada sair. */
async function deliver(
  senders: Senders,
  mode: EmailSendingMode,
  slot: ReturnType<typeof quota>,
  input: SendEmailInput,
): Promise<SendStatus | null> {
  if (mode === 'simulated') return 'SIMULATED';
  if (!slot.hasRoom()) return null;
  slot.take();
  const result = await senders.email(input).catch(() => ({ success: false as const }));
  if (result.success && !('isSimulated' in result && result.isSimulated)) return 'SENT';
  slot.refund();
  return result.success ? 'SIMULATED' : 'FAILED';
}

interface PushMessage {
  title: string;
  body: string;
  event_id: string | null;
  targets: PushTarget[];
}

export function createAuthRouter(senders: Senders = defaultSenders): Router {
  const router = Router();

  /** Recusa antes de tudo quando o servidor não pode enviar. */
  function emailMode(req: Request, res: Response): EmailSendingMode | null {
    const mode = accountEmailMode(req);
    if (mode !== 'disabled') return mode;
    res.status(503).json({
      success: false,
      code: 'email_disabled',
      error: 'email_disabled',
      message: 'O envio de e-mail está desativado neste servidor.',
    });
    return null;
  }

  router.post('/email/invites', async (req, res, next) => {
    try {
      const mode = emailMode(req, res);
      if (!mode) return;
      const who = await session(req, res);
      if (!who) return;

      const eventId: unknown = req.body?.eventId;
      const only: unknown = req.body?.eventMemberIds;
      if (!isUuid(eventId) || (only !== undefined && !(Array.isArray(only) && only.every(isUuid)))) {
        return fail(res, 400, 'invalid_request', 'Requisição inválida.');
      }
      if (!consumeRateLimit(`invites:${who.userId}`, 20)) {
        return fail(res, 429, 'rate_limited', 'Muitos envios. Aguarde alguns minutos.');
      }

      const found = await supabaseFetch<any[]>(
        who.config,
        who.token,
        // "*": o tipo e a finalidade só existem depois da migração 001200.
        `/rest/v1/events?id=eq.${eventId}&select=*,organizations(*),event_members(id,instrument),` +
          'setlist_songs(position,assigned_key,songs(title,artist,cifra_club_url,youtube_url))',
      );
      if (!found.ok) return fail(res, 502, 'database_error', 'Não foi possível ler a escala.');
      const event = found.data[0];
      if (!event || !(await canManage(who, event.organization_id))) {
        return fail(res, 403, 'not_allowed', say(ministryType(event?.organizations?.type), 'Só a liderança deste ministério envia convites.'));
      }
      if (event.status !== 'PUBLISHED') {
        return fail(res, 409, 'not_published', 'Publique a escala antes de enviar.');
      }

      const lines: { id: string; instrument: string }[] = event.event_members.filter(
        (line: { id: string }) => !only || (only as string[]).includes(line.id),
      );
      if (lines.length > 60) return fail(res, 400, 'too_many', 'Envie no máximo 60 convites por vez.');

      // Sem repertório (ou dança em culto), nenhuma música vai no convite.
      const withSongs = usesSongs(ministryType(event.organizations.type), event);
      const setlist = (withSongs ? [...event.setlist_songs] : [])
        .sort((a, b) => a.position - b.position)
        .map((item) => ({
          title: item.songs.title,
          artist: item.songs.artist,
          key: item.assigned_key,
          cifraClubUrl: item.songs.cifra_club_url,
          youtubeUrl: item.songs.youtube_url,
        }));

      const results: { eventMemberId: string; status: SendStatus; error?: string }[] = [];
      for (const line of lines) {
        const slot = quota(who.userId, event.organization_id);
        // Sem vaga no servidor, nem gasta a cota do banco.
        if (mode === 'live' && !slot.hasRoom()) {
          results.push({ eventMemberId: line.id, status: 'SKIPPED', error: 'daily_limit' });
          continue;
        }
        const recipient = await reserve(who, event.organization_id, line.id);
        if (!recipient.ok) {
          results.push({ eventMemberId: line.id, status: 'SKIPPED', error: recipient.error });
          continue;
        }
        const link = await supabaseFetch<string>(who.config, who.token, '/rest/v1/rpc/create_rsvp_link', {
          method: 'POST',
          body: { p_event_member_id: line.id },
        });
        if (!link.ok) {
          results.push({ eventMemberId: line.id, status: 'FAILED', error: 'link_failed' });
          continue;
        }
        const data = {
          memberName: recipient.name,
          instrument: line.instrument,
          organizationName: event.organizations.name,
          songsTitle: isPresentation(ministryType(event.organizations.type), event) ? 'Músicas' : undefined,
          churchName: event.organizations.church_name,
          title: event.title,
          date: event.date,
          time: event.time,
          location: event.location,
          leaderName: event.leader_name,
          // Ausente antes da migração 001600.
          rehearsal: event.rehearsal_date
            ? { date: event.rehearsal_date, time: event.rehearsal_time, location: event.rehearsal_location }
            : undefined,
          setlist,
          // Depois do #: o código não vai para os registros de acesso do site.
          link: `${siteUrl()}/#rsvp=${link.data}`,
        };
        const status = await deliver(senders, mode, slot, {
          to: recipient.email,
          subject: inviteSubject(data),
          html: inviteHtml(data),
        });
        if (!status) {
          results.push({ eventMemberId: line.id, status: 'SKIPPED', error: 'daily_limit' });
          continue;
        }
        if (status === 'SENT') {
          await supabaseFetch(who.config, who.token, `/rest/v1/event_members?id=eq.${line.id}`, {
            method: 'PATCH',
            body: { notified_at: new Date().toISOString() },
          });
        }
        results.push({ eventMemberId: line.id, status });
      }
      res.json({ success: true, mode, results });
    } catch (error) {
      next(error);
    }
  });

  router.post('/email/test', async (req, res, next) => {
    try {
      const mode = emailMode(req, res);
      if (!mode) return;
      const who = await session(req, res);
      if (!who) return;
      const organizationId: unknown = req.body?.organizationId;
      if (!isUuid(organizationId)) return fail(res, 400, 'invalid_request', 'Requisição inválida.');
      if (!(await canManage(who, organizationId))) {
        return fail(res, 403, 'not_allowed', 'Só a liderança deste ministério envia e-mail.');
      }
      const slot = quota(who.userId, organizationId);
      if (!consumeRateLimit(`test:${who.userId}`, 3) || (mode === 'live' && !slot.hasRoom())) {
        return fail(res, 429, 'rate_limited', 'Muitos envios. Aguarde alguns minutos.');
      }
      const recipient = await reserve(who, organizationId);
      if (!recipient.ok) return fail(res, 409, recipient.error ?? 'not_allowed', 'Não foi possível enviar.');
      const status = await deliver(senders, mode, slot, {
        to: recipient.email,
        subject: '4worship: e-mail de teste',
        html: '<p>O envio de e-mail do 4worship está funcionando.</p>',
      });
      if (!status) return fail(res, 429, 'rate_limited', 'Limite diário de e-mails atingido.');
      res.json({ success: status !== 'FAILED', status });
    } catch (error) {
      next(error);
    }
  });

  /** Envia um aviso e apaga os aparelhos que não existem mais. */
  async function pushMessage(
    message: PushMessage,
    push: PushConfig,
    config: SupabaseConfig,
    bearer: string | null,
  ): Promise<{ sent: number; failed: number }> {
    const { title, body, event_id: eventId, targets } = message;
    const payload = JSON.stringify({ title, body, url: eventId ? `/?eventId=${eventId}` : '/' });
    let sent = 0;
    const list = targets.slice(0, 500);
    for (let i = 0; i < list.length; i += 50) {
      const outcomes = await Promise.all(
        list.slice(i, i + 50).map(async (target) => {
          if (!isPushEndpoint(target.endpoint)) return 'failed';
          const outcome = await senders.push(target, payload, push).catch(() => 'failed' as const);
          if (outcome === 'gone') {
            await supabaseFetch(config, bearer, '/rest/v1/rpc/remove_push_subscription', {
              method: 'POST',
              body: { p_secret: push.secret, p_endpoint: target.endpoint },
            });
          }
          return outcome;
        }),
      );
      sent += outcomes.filter((o) => o === 'sent').length;
    }
    return { sent, failed: list.length - sent };
  }

  // Chamada pelo agendamento do banco (lembretes da véspera). Sem login: o passe de uso único
  // veio do banco, e é ele que o confere, junto com o segredo deste servidor.
  router.post('/push/sweep', async (req, res, next) => {
    try {
      const push = pushConfig();
      const config = supabaseConfig();
      if (!push || !config) return fail(res, 503, 'push_disabled', 'Notificações desligadas neste servidor.');
      const ticket: unknown = req.body?.ticket;
      if (typeof ticket !== 'string' || !LINK_TOKEN.test(ticket)) {
        return fail(res, 400, 'invalid_request', 'Requisição inválida.');
      }
      if (!consumeRateLimit(`push:sweep:${clientIp(req)}`, 30)) {
        return fail(res, 429, 'rate_limited', 'Muitos pedidos. Aguarde alguns minutos.');
      }
      const found = await supabaseFetch<PushMessage[]>(config, null, '/rest/v1/rpc/push_sweep', {
        method: 'POST',
        body: { p_secret: push.secret, p_ticket: ticket },
      });
      if (!found.ok) return fail(res, 403, 'not_allowed', 'Aviso não permitido.');
      let sent = 0;
      let failed = 0;
      for (const message of found.data) {
        const result = await pushMessage(message, push, config, null);
        sent += result.sent;
        failed += result.failed;
      }
      res.json({ success: true, sent, failed });
    } catch (error) {
      next(error);
    }
  });

  router.get('/push/public-key', (_req, res) => {
    const push = supabaseConfig() && pushConfig();
    res.json(push ? { enabled: true, publicKey: push.publicKey } : { enabled: false });
  });

  router.post('/push/notify', async (req, res, next) => {
    try {
      const push = pushConfig();
      const config = supabaseConfig();
      if (!push || !config) return fail(res, 503, 'push_disabled', 'Notificações desligadas neste servidor.');

      const { kind, id, token: linkToken } = req.body ?? {};
      let bearer: string | null = null;
      let args: Record<string, unknown>;
      if (kind === 'rsvp_link_declined') {
        // Recusa pelo link: sem login, vale o código do próprio link.
        const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
        if (origin && !originAllowed(origin)) return fail(res, 403, 'forbidden_origin', 'Origem não autorizada.');
        if (typeof linkToken !== 'string' || !LINK_TOKEN.test(linkToken)) {
          return fail(res, 400, 'invalid_request', 'Requisição inválida.');
        }
        if (!consumeRateLimit(`auth:${clientIp(req)}`, 120) || !consumeRateLimit(`push:link:${linkToken}`, 2)) {
          return fail(res, 429, 'rate_limited', 'Muitos pedidos. Aguarde alguns minutos.');
        }
        args = { p_kind: kind, p_token: linkToken };
      } else {
        const who = await session(req, res);
        if (!who) return;
        if (!PUSH_KINDS.includes(kind) || !isUuid(id)) {
          return fail(res, 400, 'invalid_request', 'Requisição inválida.');
        }
        const perKind = SUBSTITUTION_LIMITS[kind];
        if (
          (perKind && !consumeRateLimit(`push-kind:${who.userId}:${kind}`, perKind)) ||
          // O ensaio pode mudar várias vezes; o banco só devolve o que ainda não foi avisado.
          !consumeRateLimit(`push:${who.userId}:${kind}:${id.toLowerCase()}`, kind === 'rehearsal_changed' ? 6 : 2)
        ) {
          return fail(res, 429, 'rate_limited', 'Aviso já enviado. Aguarde alguns minutos.');
        }
        bearer = who.token;
        args = { p_kind: kind, p_id: id };
      }

      const rpc = PUSH_RPC[kind] ?? 'push_targets';
      const found = await supabaseFetch<PushMessage>(config, bearer, `/rest/v1/rpc/${rpc}`, {
        method: 'POST',
        body: { p_secret: push.secret, ...(PUSH_RPC[kind] ? { p_id: id } : args) },
      });
      if (!found.ok) return fail(res, 403, 'not_allowed', 'Aviso não permitido.');

      res.json({ success: true, ...(await pushMessage(found.data, push, config, bearer)) });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
