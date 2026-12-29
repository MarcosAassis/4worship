import React, { useEffect, useState } from 'react';
import { PeriodPicker } from '../cloud/PeriodPicker';
import { CONTACT_EMAIL, money, PERIODS, PLANS, savingPercent, TRIAL_DAYS, type PeriodId } from '../config/legal';
import { fetchApiHealth } from '../services/musicSearchApi';
import { List, Section, Title } from './parts';

const FEATURES: [string, string[]][] = [
  [
    'Escalas',
    [
      'Cultos, ensaios e apresentações com data, horário, local, líder e membros; músicas na música e nas apresentações de dança.',
      'Sugestão de membros a partir das funções, da disponibilidade e das escalas anteriores; você confere antes de aplicar.',
      'Link para confirmar presença sem precisar de conta, para enviar pelo WhatsApp.',
      'Pedido de substituição, com aceite de quem substitui e aprovação da liderança.',
      'Resumo da escala para compartilhar no WhatsApp.',
    ],
  ],
  [
    'Grupos e membros',
    [
      'Cada grupo tem um tipo (música, teatro, mídia, dança ou outros), com as suas funções.',
      'Entrada no grupo por código de convite, com papéis de administrador, líder e membro (ou músico).',
      'Cada pessoa informa os dias em que não pode; a liderança pode abrir e fechar o período de restrições.',
      'Registro de faltas, visível só para a liderança e para a própria pessoa.',
    ],
  ],
  [
    'Repertório (música e dança)',
    [
      'Músicas com tom, andamento e observações de arranjo.',
      'Links para Cifra Club, YouTube e Spotify. O app não copia cifras nem letras.',
      'Tom e voz principal definidos para cada culto.',
    ],
  ],
  [
    'No dia a dia',
    [
      'Funciona no navegador do celular e do computador, e pode ser instalado na tela de início.',
      'Tema claro e escuro.',
      'Você exclui a própria conta direto pelo app.',
    ],
  ],
];

/** null enquanto o servidor não responde: aí a página não afirma nem uma coisa nem outra. */
function usePayments() {
  const [payments, setPayments] = useState<boolean | null>(null);
  const [periods, setPeriods] = useState<Partial<Record<string, string[]>> | undefined>();
  useEffect(() => {
    void fetchApiHealth().then((health) => {
      if (!health.ok) return;
      setPayments(Boolean(health.billing));
      setPeriods(health.billingPeriods);
    });
  }, []);
  return { payments, periods };
}

export const Plans: React.FC = () => {
  const { payments, periods } = usePayments();
  const [period, setPeriod] = useState<PeriodId>('monthly');
  // Sem pagamento configurado, mostra todos os preços anunciados.
  const offered = (id: string) => (periods ? periods[id] ?? [] : PERIODS.map((item) => item.id));
  const choices = PERIODS.map((item) => item.id).filter((id) => offered('up_to_25').includes(id) || offered('unlimited').includes(id));
  const chosen = PERIODS.find((item) => item.id === period)!;
  return (
  <div className="space-y-6">
    <div className="space-y-2">
      <Title>Escalas para os grupos da sua igreja</Title>
      <p className="text-sm leading-relaxed text-slate-600">
        O 4worship reúne as escalas, os membros e, na música e na dança, o repertório dos grupos da sua igreja em um lugar só: louvor, teatro, mídia, dança e outros.
      </p>
    </div>

    <section className="space-y-3" aria-labelledby="planos">
      <h2 id="planos" className="text-base font-bold text-slate-900">Planos</h2>
      {payments === false && (
        <p className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs font-semibold text-indigo-800">
          Os planos pagos ainda não estão sendo cobrados. Hoje nada é cobrado e o app não pede dados de pagamento.
        </p>
      )}
      <PeriodPicker value={period} available={choices} onChange={setPeriod} />
      <div className="grid gap-3 sm:grid-cols-3">
        {PLANS.map((plan) => (
          <div key={plan.name} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-bold text-slate-900">{plan.name}</h3>
            <p className="mt-0.5 text-xs text-slate-500">{plan.people}</p>
            {plan.paid && !offered(plan.id).includes(period) ? (
              <p className="mt-3 text-xs font-semibold text-slate-500">Não há opção {chosen.name.toLowerCase()} neste plano.</p>
            ) : (
              <>
                <p className="mt-3 text-2xl font-black tracking-tight text-slate-900">
                  {money(plan.cents[period])}
                  {plan.paid && <span className="text-xs font-semibold text-slate-500"> {chosen.every}</span>}
                </p>
                {savingPercent(plan, period) > 0 && (
                  <p className="text-xs font-bold text-emerald-700">Economize {savingPercent(plan, period)}% em relação ao mensal</p>
                )}
              </>
            )}
            {plan.paid && (
              <>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                  Preço promocional de lançamento
                </p>
                <p className="mt-2 text-xs text-slate-600">
                  {TRIAL_DAYS} dias de teste grátis{payments === false && ', quando a cobrança começar'}.
                </p>
              </>
            )}
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">
        {payments
          ? 'O administrador da igreja assina em Configurações, na seção Plano, quando a opção estiver disponível. O valor do período é cobrado à vista pelo Stripe e renova automaticamente; cancele quando quiser. '
          : 'Antes de começar a cobrar, avisaremos. '}
        Nenhum plano pago é contratado sem a sua confirmação. Só o administrador paga: quem entra por convite não paga
        nada.
      </p>
    </section>

    {FEATURES.map(([title, items]) => (
      <Section key={title} title={title}>
        <List items={items} />
      </Section>
    ))}

    <Section title="Dúvidas">
      <p>
        Escreva para{' '}
        <a className="break-all underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
      <p>
        <a className="inline-block rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700" href="/">
          Criar conta ou entrar
        </a>
      </p>
    </Section>
  </div>
);
};
