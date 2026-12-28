// Dados de quem vende, planos e versão dos termos. Um lugar só para trocar.

export const SELLER_NAME = 'OVIA Tech';
/** Provisório: trocar quando houver um endereço definitivo. */
export const CONTACT_EMAIL = 'oviatechsolutions@gmail.com';

/**
 * Versão dos Termos e da Política aceita no app (letras, números, ponto, hífen; até 32).
 * Mudar aqui faz o app pedir o aceite de novo.
 */
export const TERMS_VERSION = '2026-12-28.2';
export const LEGAL_DATE = '28/12/2026';

export const TRIAL_DAYS = 14;

/** Os preços cobrados são os configurados no Stripe: mantenha os dois iguais. */
export const PLANS = [
  { name: 'Grátis', people: 'até 10 pessoas na equipe', price: 'R$ 0', paid: false },
  { name: 'Até 25', people: 'até 25 pessoas na equipe', price: 'R$ 19,90', paid: true },
  { name: 'Ilimitado', people: 'sem limite de pessoas', price: 'R$ 40,00', paid: true },
];
