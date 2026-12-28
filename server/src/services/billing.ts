import { supabaseConfig, type SupabaseConfig } from './supabaseUser';

export type Plan = 'up_to_25' | 'unlimited';
export type Period = 'monthly' | 'quarterly' | 'semiannual' | 'yearly';

export const PLAN_IDS: Plan[] = ['up_to_25', 'unlimited'];
export const PERIOD_IDS: Period[] = ['monthly', 'quarterly', 'semiannual', 'yearly'];

/** Um preço do Stripe por plano e período. Sem o preço, o período não é oferecido. */
export type Prices = Record<Plan, Partial<Record<Period, string>>>;

/** O mensal usa o nome sem sufixo (STRIPE_PRICE_UNLIMITED, STRIPE_PRICE_UNLIMITED_YEARLY...). */
export const priceVariable = (plan: Plan, period: Period) =>
  `STRIPE_PRICE_${plan.toUpperCase()}${period === 'monthly' ? '' : `_${period.toUpperCase()}`}`;

export function planOfPrice(prices: Prices, price: string | undefined): { plan: Plan; period: Period } | null {
  for (const plan of PLAN_IDS) {
    for (const period of PERIOD_IDS) if (price && prices[plan][period] === price) return { plan, period };
  }
  return null;
}

export const offeredPeriods = (prices: Prices): Record<Plan, Period[]> => ({
  up_to_25: PERIOD_IDS.filter((period) => prices.up_to_25[period]),
  unlimited: PERIOD_IDS.filter((period) => prices.unlimited[period]),
});

export interface BillingConfig {
  secretKey: string;
  webhookSecret: string;
  prices: Prices;
  serverSecret: string;
  siteUrl: string;
  supabase: SupabaseConfig;
  /** Marca no Stripe de qual banco é a assinatura. */
  project: string;
}

const repeated = new Set<string>();

/** null = pagamento desligado (variável faltando ou inválida). Os preços mensais são obrigatórios. */
export function billingConfig(): BillingConfig | null {
  const env = (name: string) => (process.env[name] || '').trim();
  const secretKey = env('STRIPE_SECRET_KEY');
  const webhookSecret = env('STRIPE_WEBHOOK_SECRET');
  const prices: Prices = { up_to_25: {}, unlimited: {} };
  const used = new Set<string>();
  for (const plan of PLAN_IDS) {
    for (const period of PERIOD_IDS) {
      const price = env(priceVariable(plan, period));
      if (!price) continue;
      // O mesmo preço em duas variáveis é engano: vale só a primeira.
      if (used.has(price)) {
        const name = priceVariable(plan, period);
        if (!repeated.has(name)) console.error(`[billing] ${name} repete o preço de outra variável e é ignorada.`);
        repeated.add(name);
        continue;
      }
      used.add(price);
      prices[plan][period] = price;
    }
  }
  const serverSecret = env('BILLING_SERVER_SECRET');
  const siteUrl =
    env('FRONTEND_URL').replace(/\/$/, '') ||
    (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:3000');
  const supabase = supabaseConfig();
  if (!secretKey || !webhookSecret || !prices.up_to_25.monthly || !prices.unlimited.monthly) return null;
  if (serverSecret.length < 32 || !siteUrl || !supabase) return null;
  return { secretKey, webhookSecret, prices, serverSecret, siteUrl, supabase, project: new URL(supabase.url).host };
}
