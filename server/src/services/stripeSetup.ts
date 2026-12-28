// O que o servidor confere e prepara no Stripe: os preços anunciados e o portal do assinante.
import { createHash } from 'node:crypto';
import type Stripe from 'stripe';
import { PERIODS, PLANS } from '../../../src/config/legal';
import { PERIOD_IDS, PLAN_IDS, priceVariable, type BillingConfig, type Period, type Plan, type Prices } from './billing';

const TTL_MS = 10 * 60 * 1000;

interface Checked {
  at: number;
  /** Produto do preço aprovado; null = preço errado. */
  product: string | null;
}
const checked = new Map<string, Checked>();

/** O preço tem o valor, a moeda e o intervalo anunciados para este plano e período? */
function mismatch(price: Stripe.Price, plan: Plan, period: Period): string | null {
  const cents = PLANS.find((item) => item.id === plan)!.cents[period];
  const months = PERIODS.find((item) => item.id === period)!.months;
  const recurring = price.recurring;
  if (!price.active) return 'está arquivado';
  if (price.currency !== 'brl' || price.billing_scheme !== 'per_unit' || price.unit_amount !== cents) {
    return `deveria ser um valor fixo de ${cents} centavos em BRL`;
  }
  const unit = recurring?.interval === 'month' ? 1 : recurring?.interval === 'year' ? 12 : 0;
  if (!recurring || recurring.usage_type !== 'licensed' || recurring.interval_count * unit !== months) {
    return `deveria renovar a cada ${months} ${months === 1 ? 'mês' : 'meses'}`;
  }
  return null;
}

async function check(config: BillingConfig, stripe: Stripe, plan: Plan, period: Period): Promise<string | null> {
  const id = config.prices[plan][period]!;
  const key = `${config.secretKey}|${id}|${plan}|${period}`;
  const known = checked.get(key);
  if (known && Date.now() - known.at < TTL_MS) return known.product;
  let problem: string | null;
  let product: string | null = null;
  try {
    const price = await stripe.prices.retrieve(id);
    problem = mismatch(price, plan, period);
    if (!problem) product = typeof price.product === 'string' ? price.product : price.product.id;
  } catch (error) {
    // Outra falha (Stripe fora do ar) não é guardada: tenta de novo no próximo pedido.
    if ((error as { code?: string }).code !== 'resource_missing') throw error;
    problem = 'não existe no Stripe';
  }
  if (problem) console.error(`[billing] ${priceVariable(plan, period)} não é oferecido: o preço ${problem}.`);
  checked.set(key, { at: Date.now(), product });
  return product;
}

export interface Offer {
  prices: Prices;
  /** Produto e preços aprovados, para o portal. */
  products: { product: string; prices: string[] }[];
}

/** Só o que confere com o anunciado. Um preço que não deu para ler agora fica de fora. */
export async function verifiedOffer(config: BillingConfig, stripe: Stripe): Promise<Offer> {
  const prices: Prices = { up_to_25: {}, unlimited: {} };
  const products = new Map<string, string[]>();
  const all = PLAN_IDS.flatMap((plan) =>
    PERIOD_IDS.filter((period) => config.prices[plan][period]).map((period) => ({ plan, period })),
  );
  const results = await Promise.all(
    all.map(({ plan, period }) =>
      check(config, stripe, plan, period).catch((error) => {
        console.error(`[billing] não deu para conferir ${priceVariable(plan, period)}:`, (error as Error).message);
        return null;
      }),
    ),
  );
  all.forEach(({ plan, period }, index) => {
    const product = results[index];
    if (!product) return;
    const price = config.prices[plan][period]!;
    prices[plan][period] = price;
    products.set(product, [...(products.get(product) ?? []), price]);
  });
  return { prices, products: [...products].map(([product, list]) => ({ product, prices: list })) };
}

/**
 * Regras do portal. O padrão do Stripe encerra o teste grátis (e cobra) na troca de plano; aqui o
 * teste continua, valor menor ou período mais curto só valem no fim do período, e o resto é cobrado
 * na hora, descontado o que não foi usado.
 */
function features(products: Offer['products']): Stripe.BillingPortal.ConfigurationCreateParams.Features {
  return {
    payment_method_update: { enabled: true },
    invoice_history: { enabled: true },
    subscription_cancel: { enabled: true, mode: 'at_period_end' },
    subscription_update: products.length
      ? {
          enabled: true,
          default_allowed_updates: ['price'],
          products,
          proration_behavior: 'always_invoice',
          trial_update_behavior: 'continue_trial',
          schedule_at_period_end: { conditions: [{ type: 'decreasing_item_amount' }, { type: 'shortening_interval' }] },
        }
      : { enabled: false },
  };
}

const configurations = new Map<string, string>();

/** Reaproveita a configuração já criada com as mesmas regras. */
async function configurationFor(config: BillingConfig, stripe: Stripe, products: Offer['products']): Promise<string> {
  const wanted = features(products);
  const rules = createHash('sha256').update(JSON.stringify(wanted)).digest('hex').slice(0, 32);
  const key = `${config.secretKey}|${config.project}|${rules}`;
  const known = configurations.get(key);
  if (known) return known;
  const metadata = { app: '4worship', project: config.project, rules };
  const list = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
  const found = list.data.find((item) =>
    Object.entries(metadata).every(([name, value]) => item.metadata?.[name] === value),
  );
  const id = found?.id ?? (await stripe.billingPortal.configurations.create({ features: wanted, metadata })).id;
  configurations.set(key, id);
  return id;
}

/**
 * Sempre uma configuração do app, nunca a padrão da conta. Se o Stripe recusar a troca de plano,
 * o portal abre sem ela: cartão, faturas e cancelamento continuam.
 */
export async function portalConfiguration(config: BillingConfig, stripe: Stripe): Promise<string> {
  const { products } = await verifiedOffer(config, stripe);
  try {
    return await configurationFor(config, stripe, products);
  } catch (error) {
    if (!products.length) throw error;
    console.error('[billing] portal sem troca de plano:', (error as Error).message);
    return configurationFor(config, stripe, []);
  }
}
