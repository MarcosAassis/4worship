// Servidor + Supabase LOCAL de ponta a ponta. Nenhum e-mail ou notificação sai.
// Uso: npx tsx --test supabase/tests/servidor.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import webpush from 'web-push';
import { createMusicApiApp } from '../../server/src/api';
import type { Senders } from '../../server/src/authApi';
import type { SendEmailInput } from '../../server/src/services/email';
import { buildChurch, client, day, key, ok, run, sql, url } from './apoio.mjs';

test('convite, resposta pelo link e aviso à liderança', async () => {
  const vapid = webpush.generateVAPIDKeys();
  Object.assign(process.env, {
    NODE_ENV: 'production',
    RESEND_API_KEY: 're_chave_falsa_de_teste',
    FRONTEND_URL: 'https://app.example.com',
    SUPABASE_URL: url,
    SUPABASE_PUBLISHABLE_KEY: key,
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    PUSH_SERVER_SECRET: 'segredo-somente-de-teste-local-0123456789',
  });
  sql(`select private.set_push_secret('${process.env.PUSH_SERVER_SECRET}')`);

  const mails: SendEmailInput[] = [];
  const pushes: string[] = [];
  const senders: Senders = {
    email: async (input) => (mails.push(input), { success: true }),
    push: async (_target, payload) => (pushes.push(payload), 'sent'),
  };

  const church = await buildChurch('srv');
  const { admin, musico } = church.who;
  const event = await church.event({ date: day(6), status: 'PUBLISHED' });
  ok(await admin.rpc('save_push_subscription', {
    p_endpoint: `https://fcm.googleapis.com/fcm/send/srv-${run}`, p_p256dh: 'B'.repeat(87), p_auth: 'a'.repeat(22),
  }));

  const server = http.createServer(createMusicApiApp(undefined, senders));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = async (path: string, body: unknown, token?: string) => {
    const res = await fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as any };
  };
  try {
    assert.equal((await post('/email/invites', { eventId: event.id }, musico.token)).status, 403);
    const sent = await post('/email/invites', { eventId: event.id }, admin.token);
    assert.deepEqual(sent.body.results, [{ eventMemberId: event.lines[0], status: 'SENT' }]);
    assert.equal(mails[0].to, musico.email);
    assert.ok(ok(await admin.select('event_members', `&id=eq.${event.lines[0]}`))[0].notified_at);

    const token = /#rsvp=([0-9a-f]{64})/.exec(mails[0].html)![1];
    const anon = client(null);
    assert.equal(ok(await anon.rpc('view_rsvp', { p_token: token })).instrument, 'Baixo');
    assert.equal(ok(await anon.rpc('respond_rsvp', { p_token: token, p_status: 'DECLINED', p_reason: 'x' })).ok, true);
    const notified = await post('/push/notify', { kind: 'rsvp_link_declined', token });
    assert.equal(notified.body.sent, 1);
    assert.match(pushes[0], /não poderá ir/);

    assert.equal((await post('/email/test', { organizationId: church.id }, admin.token)).body.status, 'SENT');
    assert.equal(mails[1].to, admin.email);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test('agendamento do banco chama o servidor, que envia o lembrete uma vez', async () => {
  const vapid = webpush.generateVAPIDKeys();
  Object.assign(process.env, {
    SUPABASE_URL: url,
    SUPABASE_PUBLISHABLE_KEY: key,
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    VAPID_SUBJECT: 'mailto:teste@example.com',
    PUSH_SERVER_SECRET: 'segredo-somente-de-teste-local-0123456789',
  });
  sql(`select private.set_push_secret('${process.env.PUSH_SERVER_SECRET}')`);
  const pushes: string[] = [];
  const senders: Senders = {
    email: async () => ({ success: true }),
    push: async (target, payload) => (target.endpoint.endsWith(`tick-${run}`) && pushes.push(payload), 'sent'),
  };

  // Um fuso em que agora são 19h.
  let offset = 19 - new Date().getUTCHours();
  if (offset > 14) offset -= 24;
  const tomorrow = new Date(Date.now() + offset * 3_600_000 + 86_400_000).toISOString().slice(0, 10);
  const church = await buildChurch('tick');
  const { admin, musico } = church.who;
  ok(await admin.update('organizations', `id=eq.${church.id}`, {
    time_zone: offset >= 0 ? `Etc/GMT-${offset}` : `Etc/GMT+${-offset}`,
  }));
  await church.event({ date: tomorrow, status: 'PUBLISHED' });
  ok(await musico.rpc('save_push_subscription', {
    p_endpoint: `https://fcm.googleapis.com/fcm/send/tick-${run}`, p_p256dh: 'B'.repeat(87), p_auth: 'a'.repeat(22),
  }));

  // O banco roda em um contêiner: precisa alcançar este computador.
  const server = http.createServer(createMusicApiApp(undefined, senders));
  await new Promise<void>((resolve) => server.listen(0, '0.0.0.0', resolve));
  const express = http.createServer((req, res) => {
    req.url = req.url!.replace(/^\/api/, '');
    server.emit('request', req, res);
  });
  await new Promise<void>((resolve) => express.listen(0, '0.0.0.0', resolve));
  try {
    sql(`select private.set_server_url('http://host.docker.internal:${(express.address() as AddressInfo).port}')`);
    sql('select private.push_tick()');
    for (let i = 0; i < 40 && !pushes.length; i++) await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(pushes.length, 1);
    assert.match(pushes[0], /Lembrete: é amanhã/);
    sql('select private.push_tick()');
    await new Promise((resolve) => setTimeout(resolve, 2000));
    assert.equal(pushes.length, 1);
  } finally {
    sql("select private.set_server_url('')");
    for (const s of [express, server]) {
      s.closeAllConnections();
      s.close();
    }
  }
});
