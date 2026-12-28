import { after, afterEach, before, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { createMusicApiApp } from './api';
import { applyCors, originAllowed } from './cors';
import { consumeRateLimit, rateLimitSize, resetRateLimit } from './rateLimit';
import { emailSendingMode, sendTransactionalEmail } from './services/email';
import { MusicSearchService } from './services/musicSearch';

const ENV_KEYS = [
  'NODE_ENV',
  'RESEND_API_KEY',
  'TRUST_PROXY_HOPS',
  'ALLOW_VERCEL_PREVIEWS',
  'ALLOWED_ORIGINS',
  'FRONTEND_URL',
];
const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
const realFetch = globalThis.fetch;

// Nenhum teste pode falar com serviços externos.
before(() => {
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    assert.equal(url.hostname, '127.0.0.1', `chamada externa bloqueada: ${url.host}`);
    return realFetch(input, init);
  };
});
after(() => {
  globalThis.fetch = realFetch;
});
beforeEach(() => {
  resetRateLimit();
  for (const key of ENV_KEYS) delete process.env[key];
});
afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

const MAIL = { to: 'teste@example.com', subject: 'Teste', html: '<p>oi</p>' };
const FAKE_KEY = 're_chave_falsa_de_teste';

type Listener = http.RequestListener;

async function withServer(listener: Listener, run: (base: string) => Promise<void>) {
  const server = http.createServer(listener);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

function send(base: string, headers: Record<string, string> = {}) {
  return fetch(`${base}/email/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(MAIL),
  });
}

describe('envio de e-mail sem login', () => {
  it('responde email_disabled em produção', async () => {
    process.env.NODE_ENV = 'production';
    process.env.RESEND_API_KEY = FAKE_KEY;
    process.env.FRONTEND_URL = 'https://app.example.com';

    await withServer(createMusicApiApp(), async (base) => {
      const variations: Record<string, string>[] = [
        {},
        { Origin: 'https://app.example.com' },
        { Origin: 'http://localhost:3000', 'X-Forwarded-For': '127.0.0.1' },
        { Authorization: 'Bearer x', 'X-Forwarded-Host': 'localhost' },
      ];
      for (const headers of variations) {
        const response = await send(base, headers);
        const body = await response.json();
        assert.equal(response.status, 503);
        assert.equal(body.success, false);
        assert.equal(body.code, 'email_disabled');
        assert.match(body.error, /desativado/);
      }

      const health = await (await fetch(`${base}/health`)).json();
      assert.equal(health.resend, false);
      assert.equal(health.emailSending, 'disabled');
    });
  });

  it('a função de envio também recusa em produção', async () => {
    process.env.NODE_ENV = 'production';
    process.env.RESEND_API_KEY = FAKE_KEY;
    const result = await sendTransactionalEmail(MAIL);
    assert.equal(result.code, 'email_disabled');
  });

  it('continua simulado no desenvolvimento sem chave', async () => {
    await withServer(createMusicApiApp(), async (base) => {
      const body = await (await send(base)).json();
      assert.equal(body.success, true);
      assert.equal(body.isSimulated, true);
    });
  });

  it('com chave no desenvolvimento, pedidos via proxy recebem 503', async () => {
    process.env.RESEND_API_KEY = FAKE_KEY;
    await withServer(createMusicApiApp(), async (base) => {
      const response = await send(base, { 'X-Forwarded-For': '127.0.0.1' });
      assert.equal(response.status, 503);
    });
  });

  it('com chave no desenvolvimento, só a própria máquina envia', () => {
    process.env.RESEND_API_KEY = FAKE_KEY;
    const mode = (remoteAddress: string, host: string) =>
      emailSendingMode({ socket: { remoteAddress }, headers: { host } } as http.IncomingMessage);

    assert.equal(mode('127.0.0.1', 'localhost:3000'), 'live');
    assert.equal(mode('::1', '[::1]:3000'), 'live');
    assert.equal(mode('192.168.0.20', 'localhost:3000'), 'disabled');
    assert.equal(mode('127.0.0.1', 'outro-host.example.com'), 'disabled');

    for (const name of ['forwarded', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip']) {
      const headers = { host: 'localhost:3000', [name]: 'x' };
      const req = { socket: { remoteAddress: '127.0.0.1' }, headers };
      assert.equal(emailSendingMode(req as unknown as http.IncomingMessage), 'disabled', name);
    }
  });
});

describe('limite de envios', () => {
  async function statuses(base: string, forwardedFor: (i: number) => string) {
    const result: number[] = [];
    for (let i = 0; i < 31; i += 1) {
      result.push((await send(base, { 'X-Forwarded-For': forwardedFor(i) })).status);
    }
    return result;
  }

  it('sem proxy confiável, conta pelo endereço da conexão', async () => {
    await withServer(createMusicApiApp(), async (base) => {
      const result = await statuses(base, (i) => `10.0.0.${i}`);
      assert.equal(result[30], 429);
    });
  });

  it('com um proxy, conta pelo endereço informado pelo proxy', async () => {
    process.env.TRUST_PROXY_HOPS = '1';
    await withServer(createMusicApiApp(), async (base) => {
      const result = await statuses(base, (i) => `10.0.1.${i}, 203.0.113.7`);
      assert.equal(result[29], 200);
      assert.equal(result[30], 429);
      // outro visitante, visto pelo proxy, tem sua própria cota
      const other = await send(base, { 'X-Forwarded-For': '203.0.113.8' });
      assert.equal(other.status, 200);
    });
  });

  it('vale também quando montado como middleware (plugin do Vite)', async () => {
    process.env.TRUST_PROXY_HOPS = '1';
    const api = createMusicApiApp();
    // Simula o `server.middlewares.use('/api', app)`: req e res puros do Node.
    const listener: Listener = (req, res) => {
      req.url = req.url!.replace(/^\/api/, '');
      (api as unknown as Listener)(req, res);
    };
    await withServer(listener, async (base) => {
      const result = await statuses(`${base}/api`, (i) => `10.0.2.${i}, 203.0.113.9`);
      assert.equal(result[30], 429);
    });
  });
});

describe('busca de músicas e erros', () => {
  // Serviço falso: a busca não sai da máquina.
  const fakeService = {
    isSpotifyConfigured: () => false,
    isYoutubeConfigured: () => false,
    search: async (query: string) => ({ query, results: [] }),
  } as unknown as MusicSearchService;

  it('limita as buscas por IP', async () => {
    await withServer(createMusicApiApp(fakeService), async (base) => {
      let status = 0;
      for (let i = 0; i < 60; i += 1) status = (await fetch(`${base}/music/search?q=a`)).status;
      assert.equal(status, 200);
      const blocked = await fetch(`${base}/music/search?q=a`);
      assert.equal(blocked.status, 429);
      assert.equal((await blocked.json()).error, 'rate_limited');
    });
  });

  it('apaga as janelas vencidas', () => {
    const start = Date.now();
    const clock = mock.method(Date, 'now', () => start);
    consumeRateLimit('a');
    consumeRateLimit('b');
    assert.equal(rateLimitSize(), 2);
    clock.mock.mockImplementation(() => start + 16 * 60 * 1000);
    consumeRateLimit('c');
    assert.equal(rateLimitSize(), 1);
    clock.mock.restore();
  });

  it('valores que não são texto recebem 400', async () => {
    await withServer(createMusicApiApp(fakeService), async (base) => {
      for (const value of [1, ['a'], null, { a: 1 }]) {
        const response = await fetch(`${base}/email/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ to: value, subject: value, html: value }),
        });
        assert.equal(response.status, 400);
        assert.equal((await response.json()).success, false);
      }
      const search = await fetch(`${base}/music/search?q[a]=1`);
      assert.equal(search.status, 400);
    });
  });

  it('JSON inválido recebe erro genérico em JSON', async () => {
    await withServer(createMusicApiApp(fakeService), async (base) => {
      const response = await fetch(`${base}/email/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"to":',
      });
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), {
        error: 'invalid_request',
        message: 'Requisição inválida.',
      });
    });
  });
});

describe('CORS', () => {
  it('não aceita sites da Vercel por padrão', () => {
    assert.equal(originAllowed('https://qualquer.vercel.app'), false);
  });

  it('com a liberação ligada, exige https', () => {
    process.env.ALLOW_VERCEL_PREVIEWS = 'true';
    assert.equal(originAllowed('https://app-git-x.vercel.app'), true);
    assert.equal(originAllowed('http://app.vercel.app'), false);
    assert.equal(originAllowed('https://app.vercel.app.example.com'), false);
  });

  it('em produção não libera localhost', () => {
    assert.equal(originAllowed('http://localhost:3000'), true);
    process.env.NODE_ENV = 'production';
    assert.equal(originAllowed('http://localhost:3000'), false);
  });

  it('só devolve o cabeçalho para a origem configurada', async () => {
    process.env.FRONTEND_URL = 'https://app.example.com/';
    const app = express();
    app.use(applyCors);
    await withServer(app, async (base) => {
      const header = async (origin: string) =>
        (await fetch(base, { method: 'OPTIONS', headers: { Origin: origin } })).headers.get(
          'access-control-allow-origin',
        );
      assert.equal(await header('https://app.example.com'), 'https://app.example.com');
      assert.equal(await header('https://outro.vercel.app'), null);
    });
  });
});
