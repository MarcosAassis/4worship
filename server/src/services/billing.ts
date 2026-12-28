import { supabaseConfig, type SupabaseConfig } from './supabaseUser';

export type Plan = 'up_to_25' | 'unlimited';

export interface BillingConfig {
  secretKey: string;
  webhookSecret: string;
  prices: Record<Plan, string>;
  serverSecret: string;
  siteUrl: string;
  supabase: SupabaseConfig;
  /** Marca no Stripe de qual banco é a assinatura. */
  project: string;
}

/** null = pagamento desligado (variável faltando ou inválida). */
export function billingConfig(): BillingConfig | null {
  const env = (name: string) => (process.env[name] || '').trim();
  const secretKey = env('STRIPE_SECRET_KEY');
  const webhookSecret = env('STRIPE_WEBHOOK_SECRET');
  const prices = { up_to_25: env('STRIPE_PRICE_UP_TO_25'), unlimited: env('STRIPE_PRICE_UNLIMITED') };
  const serverSecret = env('BILLING_SERVER_SECRET');
  const siteUrl =
    env('FRONTEND_URL').replace(/\/$/, '') ||
    (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:3000');
  const supabase = supabaseConfig();
  if (!secretKey || !webhookSecret || !prices.up_to_25 || !prices.unlimited) return null;
  if (serverSecret.length < 32 || !siteUrl || !supabase) return null;
  return { secretKey, webhookSecret, prices, serverSecret, siteUrl, supabase, project: new URL(supabase.url).host };
}
