import React, { useEffect, useState } from 'react';
import { CONTACT_EMAIL, PLANS, TRIAL_DAYS } from '../config/legal';
import { fetchApiHealth } from '../services/musicSearchApi';
import { List, Section, Title } from './parts';

const FEATURES: [string, string[]][] = [
  [
    'Escalas',
    [
      'Cultos e ensaios com data, horário, local, líder, equipe e músicas.',
      'Sugestão de equipe a partir das funções, da disponibilidade e das escalas anteriores; você confere antes de aplicar.',
      'Link para confirmar presença sem precisar de conta, para enviar pelo WhatsApp.',
      'Pedido de substituição, com aceite de quem substitui e aprovação da liderança.',
      'Resumo da escala para compartilhar no WhatsApp.',
    ],
  ],
  [
    'Equipe',
    [
      'Entrada na equipe por código de convite, com papéis de administrador, líder e músico.',
      'Cada pessoa informa os dias em que não pode; a liderança pode abrir e fechar o período de restrições.',
      'Registro de faltas, visível só para a liderança e para a própria pessoa.',
    ],
  ],
  [
    'Repertório',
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
  useEffect(() => {
    void fetchApiHealth().then((health) => health.ok && setPayments(Boolean(health.billing)));
  }, []);
  return payments;
}

export const Plans: React.FC = () => {
  const payments = usePayments();
  return (
  <div className="space-y-6">
    <div className="space-y-2">
      <Title>Escalas e repertório do ministério de louvor</Title>
      <p className="text-sm leading-relaxed text-slate-600">
        O 4worship reúne a escala, a equipe e as músicas da sua igreja em um lugar só.
      </p>
    </div>

    <section className="space-y-3" aria-labelledby="planos">
      <h2 id="planos" className="text-base font-bold text-slate-900">Planos</h2>
      {payments === false && (
        <p className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs font-semibold text-indigo-800">
          Os planos pagos ainda não estão sendo cobrados. Hoje nada é cobrado e o app não pede dados de pagamento.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        {PLANS.map((plan) => (
          <div key={plan.name} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-bold text-slate-900">{plan.name}</h3>
            <p className="mt-0.5 text-xs text-slate-500">{plan.people}</p>
            <p className="mt-3 text-2xl font-black tracking-tight text-slate-900">
              {plan.price}
              <span className="text-xs font-semibold text-slate-500"> por mês</span>
            </p>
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
          ? 'O administrador da igreja assina em Configurações, na seção Plano, quando a opção estiver disponível. Pagamento mensal pelo Stripe, com cancelamento quando quiser. '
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
