import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type Stripe from 'stripe';
import { createMusicApiApp } from './api';
import { billingConfig, offeredPeriods, planOfPrice } from './services/billing';

const ENV = {
  SUPABASE_URL: 'http://127.0.0.1:1',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_teste',
  FRONTEND_URL: 'https://app.example.com',
  STRIPE_SECRET_KEY: 'sk_test_falsa',
  STRIPE_WEBHOOK_SECRET: 'whsec_falso',
  STRIPE_PRICE_UP_TO_25: 'price_25',
  STRIPE_PRICE_UNLIMITED: 'price_full',
  BILLING_SERVER_SECRET: 's'.repeat(32),
};
const saved = { ...process.env };
// Stripe de mentira para a saúde do servidor: os preços deste arquivo conferem com o anunciado.
const PRICES: Record<string, [number, string]> = {
  price_25: [1990, 'month'],
  price_full: [4000, 'month'],
  price_full_ano: [39900, 'year'],
};
const stripe = {
  prices: {
    retrieve: async (id: string) => ({
      active: true, currency: 'brl', billing_scheme: 'per_unit', product: `prod_${id}`, unit_amount: PRICES[id][0],
      recurring: { interval: PRICES[id][1], interval_count: 1, usage_type: 'licensed' },
    }),
  },
} as unknown as Stripe;
const server = http.createServer(createMusicApiApp(undefined, undefined, () => stripe));
let base = '';
before(async () => {
  for (const name of Object.keys(ENV)) delete process.env[name];
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  process.env = saved;
  server.close();
});
const post = (path: string, headers: Record<string, string> = {}) =>
  fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: '{}' });

test('sem as variáveis do Stripe, o pagamento fica desligado', async () => {
  for (const path of ['/billing/checkout', '/billing/portal', '/billing/webhook', '/billing/sync']) {
    const res = await post(path);
    assert.equal(res.status, 503, path);
    assert.equal(((await res.json()) as { error: string }).error, 'billing_disabled');
  }
  assert.equal(((await (await fetch(`${base}/health`)).json()) as { billing: boolean }).billing, false);
});

test('basta uma variável faltando ou fraca', () => {
  Object.assign(process.env, ENV);
  assert.ok(billingConfig());
  for (const name of Object.keys(ENV).filter((n) => n !== 'FRONTEND_URL')) {
    delete process.env[name];
    assert.equal(billingConfig(), null, name);
    process.env[name] = ENV[name as keyof typeof ENV];
  }
  process.env.BILLING_SERVER_SECRET = 'curto';
  assert.equal(billingConfig(), null);
  process.env.BILLING_SERVER_SECRET = ENV.BILLING_SERVER_SECRET;
});

test('aviso sem assinatura válida é recusado; checkout exige login', async () => {
  Object.assign(process.env, ENV);
  assert.equal((await post('/billing/webhook')).status, 400);
  assert.equal((await post('/billing/webhook', { 'Stripe-Signature': 't=1,v1=00' })).status, 400);
  assert.equal((await post('/billing/checkout')).status, 401);
});

test('um preço por plano e período; sem preço, o período não é oferecido', async () => {
  Object.assign(process.env, ENV, { STRIPE_PRICE_UNLIMITED_YEARLY: 'price_full_ano' });
  const config = billingConfig()!;
  assert.deepEqual(offeredPeriods(config.prices), { up_to_25: ['monthly'], unlimited: ['monthly', 'yearly'] });
  assert.deepEqual(planOfPrice(config.prices, 'price_full_ano'), { plan: 'unlimited', period: 'yearly' });
  assert.equal(planOfPrice(config.prices, 'price_outro'), null);
  const health = (await (await fetch(`${base}/health`)).json()) as { billingPeriods: object };
  assert.deepEqual(health.billingPeriods, offeredPeriods(config.prices));
  // Preço repetido em outra variável é ignorado.
  process.env.STRIPE_PRICE_UNLIMITED_YEARLY = ENV.STRIPE_PRICE_UNLIMITED;
  assert.deepEqual(offeredPeriods(billingConfig()!.prices).unlimited, ['monthly']);
  delete process.env.STRIPE_PRICE_UNLIMITED_YEARLY;
});
