// Dados de quem vende, planos e versão dos termos. Um lugar só para trocar.

export const SELLER_NAME = 'OVIA Tech';
/** Provisório: trocar quando houver um endereço definitivo. */
export const CONTACT_EMAIL = 'oviatechsolutions@gmail.com';

/**
 * Versão dos Termos e da Política aceita no app (letras, números, ponto, hífen; até 32).
 * Mudar aqui faz o app pedir o aceite de novo.
 */
export const TERMS_VERSION = '2026-12-29.3';
export const LEGAL_DATE = '29/12/2026';

export const TRIAL_DAYS = 14;

export type PeriodId = 'monthly' | 'quarterly' | 'semiannual' | 'yearly';

export const PERIODS: { id: PeriodId; name: string; months: number; every: string }[] = [
  { id: 'monthly', name: 'Mensal', months: 1, every: 'por mês' },
  { id: 'quarterly', name: 'Trimestral', months: 3, every: 'a cada 3 meses' },
  { id: 'semiannual', name: 'Semestral', months: 6, every: 'a cada 6 meses' },
  { id: 'yearly', name: 'Anual', months: 12, every: 'por ano' },
];

/**
 * Totais por período, em centavos. Os preços cobrados são os configurados no Stripe: mantenha os
 * dois iguais.
 */
export const PLANS: { id: 'free' | 'up_to_25' | 'unlimited'; name: string; people: string; paid: boolean; cents: Record<PeriodId, number> }[] = [
  { id: 'free', name: 'Grátis', people: 'até 10 pessoas na equipe', paid: false, cents: { monthly: 0, quarterly: 0, semiannual: 0, yearly: 0 } },
  { id: 'up_to_25', name: 'Até 25', people: 'até 25 pessoas na equipe', paid: true, cents: { monthly: 1990, quarterly: 5490, semiannual: 10490, yearly: 19900 } },
  { id: 'unlimited', name: 'Ilimitado', people: 'sem limite de pessoas', paid: true, cents: { monthly: 4000, quarterly: 10990, semiannual: 20990, yearly: 39900 } },
];

export const money = (cents: number) => (cents ? `R$ ${(cents / 100).toFixed(2).replace('.', ',')}` : 'R$ 0');

/** "R$ 199,00 por ano" */
export const priceText = (plan: (typeof PLANS)[number], period: PeriodId) =>
  `${money(plan.cents[period])} ${PERIODS.find((item) => item.id === period)!.every}`;

/** Economia contra pagar o mensal pelo mesmo tempo, em % arredondada para baixo. */
export function savingPercent(plan: (typeof PLANS)[number], period: PeriodId): number {
  const full = plan.cents.monthly * PERIODS.find((item) => item.id === period)!.months;
  return full ? Math.max(0, Math.floor(((full - plan.cents[period]) * 100) / full)) : 0;
}

// Simulação de preços em estudo, só para a página de planos. Não altera a cobrança nem os Termos.
export interface PriceTier { name: string; cents: Record<PeriodId, number> }

export const MINISTRY_TIERS: PriceTier[] = [
  { name: 'Grátis até 10', cents: { monthly: 0, quarterly: 0, semiannual: 0, yearly: 0 } },
  { name: 'Até 15', cents: { monthly: 1490, quarterly: 4090, semiannual: 7790, yearly: 14900 } },
  { name: 'Até 25', cents: { monthly: 2290, quarterly: 6290, semiannual: 11990, yearly: 22900 } },
  { name: 'Até 40', cents: { monthly: 2990, quarterly: 8190, semiannual: 15690, yearly: 29900 } },
  { name: 'Até 50', cents: { monthly: 3690, quarterly: 10190, semiannual: 19390, yearly: 36900 } },
  { name: 'Até 60', cents: { monthly: 4290, quarterly: 11790, semiannual: 22490, yearly: 42900 } },
  { name: 'Até 70', cents: { monthly: 4890, quarterly: 13490, semiannual: 25690, yearly: 48900 } },
  { name: 'Até 80', cents: { monthly: 5490, quarterly: 15090, semiannual: 28790, yearly: 54900 } },
  { name: 'Até 90', cents: { monthly: 5990, quarterly: 16490, semiannual: 31490, yearly: 59900 } },
  { name: 'Até 100', cents: { monthly: 6490, quarterly: 17890, semiannual: 34090, yearly: 64900 } },
  { name: 'Ilimitado', cents: { monthly: 8490, quarterly: 23390, semiannual: 44590, yearly: 84900 } },
];

export const CHURCH_TIERS: PriceTier[] = [
  { name: 'Grátis até 10', cents: { monthly: 0, quarterly: 0, semiannual: 0, yearly: 0 } },
  { name: 'Até 25', cents: { monthly: 2490, quarterly: 6890, semiannual: 13090, yearly: 24900 } },
  { name: 'Até 40', cents: { monthly: 3490, quarterly: 9590, semiannual: 18290, yearly: 34900 } },
  { name: 'Até 50', cents: { monthly: 4190, quarterly: 11490, semiannual: 21990, yearly: 41900 } },
  { name: 'Até 60', cents: { monthly: 4790, quarterly: 13190, semiannual: 25190, yearly: 47900 } },
  { name: 'Ilimitado', cents: { monthly: 9990, quarterly: 27490, semiannual: 52490, yearly: 99900 } },
];
