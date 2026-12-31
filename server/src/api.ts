import express, { NextFunction, Request, Response, Router } from 'express';
import { MusicSearchService, SpotifyUnavailableError } from './services/musicSearch';
import {
  emailDisabledResult,
  emailSendingMode,
  resendFromEmail,
  sendTransactionalEmail,
} from './services/email';
import { clientIp, consumeRateLimit, trustProxyHops } from './rateLimit';
import { originAllowed } from './cors';
import { createDataRouter } from './dataStore';
import { createBillingRouter, defaultStripe, type StripeFactory } from './billingApi';
import { billingConfig, offeredPeriods, type BillingConfig } from './services/billing';
import { verifiedOffer } from './services/stripeSetup';
import { accountEmailMode, createAuthRouter, type Senders } from './authApi';
import { pushConfig } from './services/push';
import { supabaseConfig } from './services/supabaseUser';

const MAX_SEARCHES = 60;

const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Responde em JSON, sem expor detalhes internos (o padrão do Express é HTML). */
function jsonErrorHandler(error: unknown, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) {
    next(error);
    return;
  }
  const status = (error as { status?: unknown } | null)?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    res.status(status).json({ error: 'invalid_request', message: 'Requisição inválida.' });
    return;
  }
  console.error('[api]', error);
  res.status(500).json({ error: 'internal_error', message: 'Erro interno. Tente novamente.' });
}

/** A saúde do servidor não espera o Stripe: depois de um instante, responde sem os períodos. */
async function billingPeriods(config: BillingConfig, makeStripe: StripeFactory) {
  let timer: NodeJS.Timeout | undefined;
  const offer = await Promise.race([
    verifiedOffer(config, makeStripe(config)),
    new Promise<null>((resolve) => (timer = setTimeout(resolve, 2500, null))),
  ]);
  clearTimeout(timer);
  return offer ? offeredPeriods(offer.prices) : undefined;
}

export function createMusicApiRouter(service = MusicSearchService.fromEnv(), makeStripe = defaultStripe): Router {
  const router = Router();

  const healthPayload = async (req: Request) => {
    const emailSending = emailSendingMode(req);
    const billing = billingConfig();
    return {
      ok: true as const,
      spotify: service.isSpotifyConfigured(),
      youtube: service.isYoutubeConfigured(),
      // true só quando um pedido como este resultaria em e-mail de verdade
      resend: emailSending === 'live',
      emailSending,
      fromEmail: resendFromEmail(),
      // Convites (com login) e notificações
      inviteEmail: accountEmailMode(req),
      push: Boolean(supabaseConfig() && pushConfig()),
      billing: Boolean(billing),
      billingPeriods: billing ? await billingPeriods(billing, makeStripe) : undefined,
    };
  };

  router.get('/health', async (req, res, next) => {
    try {
      res.json(await healthPayload(req));
    } catch (error) {
      next(error);
    }
  });

  router.get('/music/health', async (req, res, next) => {
    try {
      res.json(await healthPayload(req));
    } catch (error) {
      next(error);
    }
  });

  // POST: leva também os cantores do repertório, que ajudam a reconhecer o que é gospel.
  router.post('/music/search', express.json({ limit: '20kb' }), (req, res) => searchMusic(req, res));
  router.get('/music/search', (req, res) => searchMusic(req, res));

  async function searchMusic(req: Request, res: Response) {
    try {
      if (!consumeRateLimit(`search:${clientIp(req)}`, MAX_SEARCHES)) {
        res.status(429).json({
          error: 'rate_limited',
          message: 'Muitas buscas. Aguarde alguns minutos e tente novamente.',
        });
        return;
      }

      const q = asString(req.body?.q ?? req.query.q).trim();
      const artists = (Array.isArray(req.body?.artists) ? (req.body.artists as unknown[]) : [])
        .filter((a): a is string => typeof a === 'string' && a.length <= 100)
        .slice(0, 200);
      if (!q) {
        res.status(400).json({
          error: 'invalid_query',
          message: 'Informe o parâmetro q com o nome da música ou artista.',
        });
        return;
      }
      if (q.length > 120) {
        res.status(400).json({
          error: 'invalid_query',
          message: 'A busca deve ter no máximo 120 caracteres.',
        });
        return;
      }

      const payload = await service.search(q, artists);
      res.json(payload);
    } catch (error) {
      if (error instanceof SpotifyUnavailableError) {
        res.status(503).json({
          error: 'spotify_unavailable',
          message: error.message,
        });
        return;
      }

      console.error('[music-search]', error);
      res.status(500).json({
        error: 'search_failed',
        message: 'Não foi possível concluir a busca. Tente novamente.',
      });
    }
  }

  router.post('/email/send', async (req, res) => {
    try {
      if (emailSendingMode(req) === 'disabled') {
        res.status(503).json(emailDisabledResult());
        return;
      }

      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      if (origin && !originAllowed(origin)) {
        res.status(403).json({
          error: 'forbidden_origin',
          message: 'Origem não autorizada.',
        });
        return;
      }

      const ip = clientIp(req);
      if (!consumeRateLimit(`email:${ip}`)) {
        res.status(429).json({
          error: 'rate_limited',
          message: 'Muitos envios. Aguarde alguns minutos e tente novamente.',
        });
        return;
      }

      const to = asString(req.body?.to);
      const subject = asString(req.body?.subject);
      const html = asString(req.body?.html);
      const result = await sendTransactionalEmail({ to, subject, html });
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      console.error('[email-send]', error);
      res.status(500).json({
        success: false,
        error: 'Não foi possível enviar o e-mail. Tente novamente.',
      });
    }
  });

  return router;
}

export function createMusicApiApp(service?: MusicSearchService, senders?: Senders, stripe?: StripeFactory) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxyHops());
  // Antes do leitor geral: os dados têm um limite de tamanho próprio.
  app.use(createDataRouter());
  // Antes do leitor geral: o aviso do Stripe precisa do corpo sem interpretar.
  app.use(createBillingRouter(stripe));
  app.use(express.json({ limit: '800kb' }));
  app.use(createAuthRouter(senders));
  app.use(createMusicApiRouter(service ?? MusicSearchService.fromEnv(), stripe));
  app.use(jsonErrorHandler);
  return app;
}
