// Rotas com login, com um Supabase de mentira na própria máquina. Nada sai daqui.
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import webpush from 'web-push';
import { createMusicApiApp } from './api';
import { resetDailyQuota, type Senders } from './authApi';
import { resetRateLimit } from './rateLimit';
import type { SendEmailInput } from './services/email';
import { inviteHtml, inviteSubject, plainText } from './services/inviteEmail';
import { isPushEndpoint } from './services/push';
import { supabaseConfig } from './services/supabaseUser';

const ENV = [
  'NODE_ENV', 'RESEND_API_KEY', 'FRONTEND_URL', 'ALLOWED_ORIGINS', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY',
  'VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY',
  'VAPID_SUBJECT', 'PUSH_SERVER_SECRET', 'EMAIL_DAILY_LIMIT',
];
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
const realFetch = globalThis.fetch;

const EVENT = '11111111-1111-4111-8111-111111111111';
const LINE = '22222222-2222-4222-8222-222222222222';
const ORG = '33333333-3333-4333-8333-333333333333';
const LINK = 'a'.repeat(64);

let supabaseUrl = '';
let role = 'ADMIN';
let status = 'PUBLISHED';
let calls: string[] = [];
let targets: unknown[] = [];
let reserveError = '';
let lineCount = 1;

const fake = http.createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    const url = req.url!;
    calls.push(`${req.method} ${url.split('?')[0]} ${body}`);
    const send = (data: unknown, code = 200) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    if (url === '/auth/v1/user') {
      return req.headers.authorization === 'Bearer good.jwt.token' ? send({ id: 'u1' }) : send({}, 401);
    }
    if (url.startsWith('/rest/v1/events')) {
      return send([{
        organization_id: ORG, title: '<b>Culto</b>', date: '2030-01-06', time: '19:00:00', location: 'Salão',
        leader_name: 'Líder', status, organizations: { name: 'Ministério', church_name: null },
        event_members: Array.from({ length: lineCount }, () => ({ id: LINE, instrument: 'Baixo' })),
        setlist_songs: [{ position: 1, assigned_key: 'G', songs: { title: 'Canção', artist: 'Banda',
          cifra_club_url: 'https://www.cifraclub.com.br/x/', youtube_url: 'https://golpe.example.com/' } }],
      }]);
    }
    if (url.startsWith('/rest/v1/members')) return send([{ role }]);
    if (url === '/rest/v1/rpc/reserve_email') {
      return send(reserveError ? { ok: false, error: reserveError }
        : { ok: true, email: 'pessoa@example.com', name: 'Pessoa' });
    }
    if (url === '/rest/v1/rpc/create_rsvp_link') return send(LINK);
    if (url === '/rest/v1/rpc/push_targets') return send({ title: 'T', body: 'B', event_id: EVENT, targets });
    if (url === '/rest/v1/rpc/push_rehearsal') return send({ title: 'Ensaio', body: 'B', event_id: EVENT, targets });
    if (url === '/rest/v1/rpc/push_notice') return send({ title: 'Aviso', body: 'B', event_id: null, targets });
    if (url === '/rest/v1/rpc/push_sweep') {
      return JSON.parse(body).p_ticket === LINK
        ? send([{ title: 'Lembrete', body: 'B', event_id: EVENT, targets }])
        : send({ message: 'not_allowed' }, 403);
    }
    return send([]);
  });
});

before(async () => {
  await new Promise<void>((resolve) => fake.listen(0, '127.0.0.1', resolve));
  supabaseUrl = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    assert.equal(url.hostname, '127.0.0.1', `chamada externa bloqueada: ${url.host}`);
    return realFetch(input, init);
  };
});
after(() => {
  globalThis.fetch = realFetch;
  fake.closeAllConnections();
  fake.close();
});

beforeEach(() => {
  resetRateLimit();
  resetDailyQuota();
  reserveError = '';
  lineCount = 1;
  for (const k of ENV) delete process.env[k];
  process.env.SUPABASE_URL = supabaseUrl;
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_teste';
  process.env.FRONTEND_URL = 'https://app.example.com';
  process.env.NODE_ENV = 'production';
  process.env.RESEND_API_KEY = 're_chave_falsa_de_teste';
  role = 'ADMIN';
  status = 'PUBLISHED';
  calls = [];
  targets = [];
});
afterEach(() => {
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

function fakeSenders() {
  const mails: SendEmailInput[] = [];
  const pushes: string[] = [];
  const senders: Senders = {
    email: async (input) => (mails.push(input), { success: true }),
    push: async (target) => (pushes.push(target.endpoint), target.endpoint.endsWith('velho') ? 'gone' : 'sent'),
  };
  return { mails, pushes, senders };
}

async function withApi(
  senders: Senders,
  run: (post: (path: string, body: unknown, token?: string | null) => Promise<{ status: number; body: any }>, base: string) => Promise<void>,
) {
  const server = http.createServer(createMusicApiApp(undefined, senders));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await run(async (path, body, token = 'good.jwt.token') => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) });
      return { status: res.status, body: await res.json() };
    }, base);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

describe('convites por e-mail', () => {
  it('sem login válido ou sem papel de liderança não envia', async () => {
    const { mails, senders } = fakeSenders();
    await withApi(senders, async (post) => {
      assert.equal((await post('/email/invites', { eventId: EVENT }, null)).status, 401);
      assert.equal((await post('/email/invites', { eventId: EVENT }, 'bad.jwt.token')).status, 401);
      role = 'MUSICIAN';
      assert.equal((await post('/email/invites', { eventId: EVENT })).status, 403);
      assert.equal((await post('/email/test', { organizationId: ORG })).status, 403);
      role = 'ADMIN';
      status = 'DRAFT';
      assert.equal((await post('/email/invites', { eventId: EVENT })).status, 409);
      assert.equal((await post('/email/invites', { eventId: 'x&select=*' })).status, 400);
    });
    assert.equal(mails.length, 0);
  });

  it('destinatário e texto vêm do banco, não do pedido', async () => {
    const { mails, senders } = fakeSenders();
    await withApi(senders, async (post) => {
      const res = await post('/email/invites', {
        eventId: EVENT, to: 'vitima@example.com', subject: 'golpe', html: '<a href="https://golpe">',
      });
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.results, [{ eventMemberId: LINE, status: 'SENT' }]);
      assert.ok(!JSON.stringify(res.body).includes(LINK), 'o código não volta na resposta');
    });
    assert.equal(mails.length, 1);
    assert.equal(mails[0].to, 'pessoa@example.com');
    assert.ok(mails[0].html.includes(`https://app.example.com/#rsvp=${LINK}`));
    assert.ok(mails[0].html.includes('&lt;b&gt;Culto&lt;/b&gt;'));
    assert.ok(!mails[0].html.includes('golpe'));
    assert.ok(calls.some((c) => c.startsWith('PATCH /rest/v1/event_members') && c.includes('notified_at')));
  });

  it('em produção sem chave ou sem endereço do site fica desativado', async () => {
    const { mails, senders } = fakeSenders();
    delete process.env.RESEND_API_KEY;
    await withApi(senders, async (post) => {
      assert.equal((await post('/email/invites', { eventId: EVENT })).body.code, 'email_disabled');
      process.env.RESEND_API_KEY = 're_chave_falsa_de_teste';
      delete process.env.FRONTEND_URL;
      assert.equal((await post('/email/invites', { eventId: EVENT })).status, 503);
      // A rota antiga, com texto livre, continua desativada mesmo com login.
      process.env.FRONTEND_URL = 'https://app.example.com';
      const old = await post('/email/send', { to: 'a@example.com', subject: 's', html: 'h' });
      assert.equal(old.body.code, 'email_disabled');
    });
    assert.equal(mails.length, 0);
  });

  it('limita o teste de envio e o total do dia', async () => {
    const { senders } = fakeSenders();
    await withApi(senders, async (post) => {
      for (let i = 0; i < 3; i += 1) assert.equal((await post('/email/test', { organizationId: ORG })).status, 200);
      assert.equal((await post('/email/test', { organizationId: ORG })).status, 429);
    });
  });

  it('o teto do servidor só conta e-mail que saiu, com fatia por conta', async () => {
    process.env.EMAIL_DAILY_LIMIT = '10'; // fatia de 2 por conta e por igreja
    lineCount = 5;
    const { mails, senders } = fakeSenders();
    let failing = true;
    const flaky: Senders = { ...senders, email: async (input) => (failing ? { success: false } : senders.email(input)) };
    await withApi(flaky, async (post) => {
      const statuses = async () =>
        (await post('/email/invites', { eventId: EVENT })).body.results.map((r: { status: string }) => r.status);
      reserveError = 'not_sendable';
      assert.deepEqual(await statuses(), Array(5).fill('SKIPPED'));
      reserveError = '';
      assert.deepEqual(await statuses(), Array(5).fill('FAILED'));
      failing = false;
      assert.deepEqual(await statuses(), ['SENT', 'SENT', 'SKIPPED', 'SKIPPED', 'SKIPPED']);
    });
    assert.equal(mails.length, 2);
  });

  it('tira endereços dos campos que vão no e-mail e no assunto', () => {
    for (const bad of [
      'acesse http://golpe.example/x', 'www.golpe.tk', 'golpe.com.br/entrar', 'pix@golpe.net', '10.0.0.1/a',
      'golpe\u200b.com', 'golpe\u3002com', 'golpe\uff0ecom',
    ]) {
      assert.doesNotMatch(plainText(bad), /golpe\.|http:|www\.|10\.0/, bad);
    }
    // Terminação fora da lista: separa o ponto, e não vira link.
    assert.equal(plainText('golpe.qualquercoisa'), 'golpe. qualquercoisa');
    assert.equal(plainText('Culto das 19.30h - Sr. João'), 'Culto das 19.30h - Sr. João');
    const link = 'https://app.example.com/#rsvp=x';
    const html = inviteHtml({
      memberName: 'a.com', instrument: 'b.com', organizationName: 'c.com', churchName: 'd.com', title: 'e.com',
      date: '2030-01-01', time: '10:00', location: 'f.com', leaderName: 'g.com', link,
      setlist: [{ title: 'h.com', artist: 'i.com', key: 'C', youtubeUrl: 'https://www.youtube.com/redirect?q=x' }],
    });
    assert.doesNotMatch(html.replace(link, ''), /[a-i]\.com|redirect/);
    assert.ok(html.includes(`href="${link}"`));
    assert.doesNotMatch(inviteSubject({ title: 'ganhe em golpe.com', date: '2030-01-01' }), /golpe\.com/);
  });

  it('só monta link para domínios esperados', () => {
    const html = inviteHtml({
      memberName: 'a', instrument: 'b', organizationName: 'c', title: 'd', date: '2030-01-01', time: '10:00',
      location: '', leaderName: '', link: 'https://app.example.com/#rsvp=x',
      setlist: [{ title: 't', artist: 'a', key: 'C', youtubeUrl: 'https://youtube.com.golpe.example.com/v' }],
    });
    assert.ok(!html.includes('golpe'));
  });

  it('recusa chave secreta no servidor', () => {
    process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_secret_abc';
    assert.equal(supabaseConfig(), null);
    const payload = Buffer.from('{"role":"service_role"}').toString('base64url');
    process.env.SUPABASE_PUBLISHABLE_KEY = `x.${payload}.y`;
    assert.equal(supabaseConfig(), null);
  });
});

describe('notificações', () => {
  const vapid = webpush.generateVAPIDKeys();
  const enable = () => {
    process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
    process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
    process.env.PUSH_SERVER_SECRET = 's'.repeat(40);
  };
  const target = (path: string) => ({ endpoint: `https://fcm.googleapis.com/${path}`, p256dh: 'p', auth: 'a' });

  it('sem chaves ficam desligadas', async () => {
    const { pushes, senders } = fakeSenders();
    await withApi(senders, async (post, base) => {
      assert.deepEqual(await (await fetch(`${base}/push/public-key`)).json(), { enabled: false });
      const res = await post('/push/notify', { kind: 'event_published', id: EVENT });
      assert.equal(res.status, 503);
      assert.equal(res.body.error, 'push_disabled');
    });
    assert.equal(pushes.length, 0);
  });

  it('limita avisos de substituição por pessoa e tipo, mesmo com pedido novo', async () => {
    enable();
    const { senders } = fakeSenders();
    await withApi(senders, async (post) => {
      const notify = async (n: number) =>
        (await post('/push/notify', { kind: 'substitution_requested', id: EVENT.replace(/.$/, String(n)) })).status;
      for (let n = 0; n < 3; n += 1) assert.equal(await notify(n), 200);
      assert.equal(await notify(3), 429);
    });
  });

  it('envia só para serviços conhecidos e apaga aparelho que sumiu', async () => {
    enable();
    targets = [target('novo'), target('velho'), { ...target('x'), endpoint: 'https://127.0.0.1/interno' }];
    const { pushes, senders } = fakeSenders();
    await withApi(senders, async (post, base) => {
      const key = await (await fetch(`${base}/push/public-key`)).json();
      assert.deepEqual(key, { enabled: true, publicKey: vapid.publicKey });
      assert.equal((await post('/push/notify', { kind: 'event_published', id: EVENT }, null)).status, 401);
      const res = await post('/push/notify', { kind: 'event_published', id: EVENT });
      assert.deepEqual(res.body, { success: true, sent: 1, failed: 2 });
      assert.equal((await post('/push/notify', { kind: 'rsvp_link_declined', token: LINK }, null)).status, 200);
      assert.equal((await post('/push/notify', { kind: 'rsvp_link_declined', token: 'x' }, null)).status, 400);
    });
    assert.ok(pushes.every((endpoint) => isPushEndpoint(endpoint)));
    assert.ok(calls.some((c) => c.includes('remove_push_subscription') && c.includes('velho')));
  });

  it('ensaio e recado usam as funções próprias; recado abre o início', async () => {
    enable();
    targets = [target('novo')];
    const payloads: string[] = [];
    const senders: Senders = { email: async () => ({ success: true }), push: async (_t, p) => (payloads.push(p), 'sent') };
    await withApi(senders, async (post) => {
      assert.equal((await post('/push/notify', { kind: 'rehearsal_changed', id: EVENT })).body.sent, 1);
      assert.equal((await post('/push/notify', { kind: 'notice_published', id: EVENT })).body.sent, 1);
      assert.equal((await post('/push/notify', { kind: 'notice_published', id: EVENT }, null)).status, 401);
    });
    assert.deepEqual(payloads.map((p) => JSON.parse(p).url), [`/?eventId=${EVENT}`, '/']);
  });

  it('agendamento: exige o passe, que o banco confere', async () => {
    const { pushes, senders } = fakeSenders();
    await withApi(senders, async (post) => {
      assert.equal((await post('/push/sweep', { ticket: LINK }, null)).status, 503);
      enable();
      targets = [target('novo')];
      for (const ticket of [undefined, 'x', 'A'.repeat(64)]) {
        assert.equal((await post('/push/sweep', { ticket }, null)).status, 400);
      }
      assert.equal((await post('/push/sweep', { ticket: 'b'.repeat(64) }, null)).status, 403);
      assert.deepEqual((await post('/push/sweep', { ticket: LINK }, null)).body, { success: true, sent: 1, failed: 0 });
    });
    assert.equal(pushes.length, 1);
  });
});
