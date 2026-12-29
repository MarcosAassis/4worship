// Dados de quem vende, planos e versão dos termos. Um lugar só para trocar.

export const SELLER_NAME = 'OVIA Tech';
/** Provisório: trocar quando houver um endereço definitivo. */
export const CONTACT_EMAIL = 'oviatechsolutions@gmail.com';

/**
 * Versão dos Termos e da Política aceita no app (letras, números, ponto, hífen; até 32).
 * Mudar aqui faz o app pedir o aceite de novo.
 */
export const TERMS_VERSION = '2026-12-29.1';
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
