// Stripe de mentira, só para os testes: guarda tudo na memória.
import Stripe from 'stripe';

export function fakeStripe() {
  let n = 0;
  const customers = new Map<string, any>();
  const subs = new Map<string, any>();
  const sessions: { id: string; status: string; params: Stripe.Checkout.SessionCreateParams }[] = [];
  const cards = new Map<string, string>(); // cartão -> cliente
  const schedules = new Set<string>();
  const invoices: { id: string; subscription: string; amount_paid: number; intent: string }[] = [];
  const refunds: string[] = [];
  const state = { failing: false, failingCancel: false };
  const missing = () => Object.assign(new Error('No such object'), { code: 'resource_missing' });
  const check = () => {
    if (state.failing) throw new Error('Stripe fora do ar');
  };
  const find = <T>(map: Map<string, T>, id: string) => {
    check();
    const found = map.get(id);
    if (!found) throw missing();
    return found;
  };

  const stripe = {
    webhooks: new Stripe('sk_test_x').webhooks,
    customers: {
      create: async (params: object) => {
        const customer = { id: `cus_${++n}_${Date.now()}`, ...params };
        customers.set(customer.id, customer);
        return customer;
      },
      update: async (id: string, params: object) => Object.assign(find(customers, id), params),
      listPaymentMethods: async (id: string) => ({
        data: [...cards].filter(([, owner]) => owner === id).map(([card]) => ({ id: card })),
      }),
    },
    paymentMethods: { detach: async (id: string) => void cards.delete(id) },
    subscriptions: {
      retrieve: async (id: string) => structuredClone(find(subs, id)),
      list: async ({ customer }: { customer: string }) => {
        find(customers, customer);
        return { data: [...subs.values()].filter((s) => s.customer === customer) };
      },
      cancel: async (id: string) => {
        if (state.failingCancel) throw new Error('falha no cancelamento');
        return Object.assign(find(subs, id), { status: 'canceled' });
      },
      update: async (id: string, params: object) => {
        if (state.failingCancel) throw new Error('falha no cancelamento');
        if (find(subs, id).schedule) throw new Error('assinatura com agendamento');
        return Object.assign(find(subs, id), params);
      },
    },
    subscriptionSchedules: {
      release: async (id: string) => {
        schedules.delete(id);
        for (const sub of subs.values()) if (sub.schedule === id) sub.schedule = null;
      },
    },
    invoices: {
      list: async ({ subscription }: { subscription: string }) => ({
        data: invoices.filter((i) => i.subscription === subscription),
      }),
    },
    invoicePayments: {
      list: async ({ invoice }: { invoice: string }) => ({
        data: invoices.filter((i) => i.id === invoice).map((i) => ({ payment: { payment_intent: i.intent } })),
      }),
    },
    refunds: {
      create: async ({ payment_intent }: { payment_intent: string }) => {
        check();
        if (refunds.includes(payment_intent)) throw Object.assign(new Error('já'), { code: 'charge_already_refunded' });
        refunds.push(payment_intent);
      },
    },
    checkout: {
      sessions: {
        create: async (params: Stripe.Checkout.SessionCreateParams) => {
          const session = { id: `cs_${++n}`, status: 'open', params };
          sessions.push(session);
          return { id: session.id, url: `https://checkout.example/${session.id}` };
        },
        list: async ({ customer }: { customer: string }) => ({
          data: sessions.filter((s) => s.status === 'open' && s.params.customer === customer),
        }),
        expire: async (id: string) => Object.assign(sessions.find((s) => s.id === id)!, { status: 'expired' }),
      },
    },
    billingPortal: { sessions: { create: async () => ({ url: 'https://portal.example/x' }) } },
  };

  /** O que o Stripe faria quando a pessoa termina de pagar. */
  function subscribe(session: (typeof sessions)[number], { status }: { status: string }) {
    session.status = 'complete';
    const now = Math.floor(Date.now() / 1000);
    const data = session.params.subscription_data!;
    cards.set(`pm_${++n}`, session.params.customer as string);
    const sub = {
      id: `sub_${++n}_${Date.now()}`,
      customer: session.params.customer as string,
      status,
      metadata: { ...session.params.subscription_data!.metadata } as Record<string, string>,
      items: { data: [{ price: { id: session.params.line_items![0].price! }, current_period_end: now + 30 * 86400 }] },
      trial_end: data.trial_end ?? (data.trial_period_days ? now + 14 * 86400 : null),
      cancel_at: null as number | null,
      cancel_at_period_end: false,
      created: now,
      schedule: null as string | null,
    };
    // Sem teste grátis, o pagamento é na hora.
    if (status === 'active') invoices.push({ id: `in_${++n}`, subscription: sub.id, amount_paid: 1990, intent: `pi_${n}` });
    subs.set(sub.id, sub);
    return sub;
  }

  return Object.assign(state, { stripe: stripe as unknown as Stripe, customers, cards, subs, sessions, schedules, invoices, refunds, subscribe });
}
