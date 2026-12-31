import React, { useEffect, useState } from 'react';
import { PeriodPicker } from '../cloud/PeriodPicker';
import { CHURCH_TIERS, CONTACT_EMAIL, MINISTRY_TIERS, money, PERIODS, TRIAL_DAYS, type PeriodId } from '../config/legal';
import { fetchApiHealth } from '../services/musicSearchApi';
import { List, Section, Title } from './parts';

const FEATURES: [string, string[]][] = [
  [
    'Escalas',
    [
      'Cultos, ensaios e apresentações com data, horário, local, ministro do dia e membros; músicas na música e nas apresentações de dança.',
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
      'Cada pessoa informa os dias em que não pode.',
      'Registro de faltas, visível para a liderança, para a própria pessoa e, se o ministério estiver em uma igreja, para os administradores e membros da igreja.',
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

const TIER_GROUPS = [
  { title: 'Ministério independente', hint: 'Pessoas na equipe de um grupo.', tiers: MINISTRY_TIERS },
  { title: 'Igreja', hint: 'Vagas divididas entre os ministérios; a mesma conta usa uma vaga só.', tiers: CHURCH_TIERS },
];

/** O que cada tipo de plano tem: [recurso, plano individual, plano igreja]. */
const COMPARISON: [string, boolean, boolean | 'soon'][] = [
  ['Escalas, equipe e repertório', true, true],
  ['Painel com a visão da igreja', false, true],
  ['Ver escalas e equipe de cada ministério, só para leitura', false, true],
  ['Dividir e mover vagas entre ministérios', false, true],
  ['Pessoa em dois ministérios usa uma vaga só*', false, true],
  ['Responsável não ocupa vaga, se não participar de um ministério', false, true],
  ['Responsáveis em três níveis de acesso', false, true],
  ['Um plano só para todos os ministérios', false, true],
  ['API para criar seus próprios painéis', false, 'soon'],
];

const Mark: React.FC<{ has: boolean }> = ({ has }) => (
  <span
    role="img"
    aria-label={has ? 'Tem' : 'Não tem'}
    className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-sm font-black ${has ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-400'}`}
  >
    {has ? '✓' : '✕'}
  </span>
);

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
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800">
        Valores em estudo: podem mudar antes de a cobrança começar.
      </p>
      {TIER_GROUPS.map((group) => (
        <div key={group.title} className="space-y-2">
          <h3 className="text-sm font-bold text-slate-900">{group.title}</h3>
          <p className="text-xs text-slate-500">{group.hint}</p>
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {group.tiers.map((tier) => (
              <li key={tier.name} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="text-sm font-bold text-slate-900">{tier.name}</span>
                <span className="text-right">
                  <span className="text-lg font-black tracking-tight text-slate-900">{money(tier.cents[period])}</span>
                  {tier.cents.monthly > 0 && <span className="text-xs font-semibold text-slate-500"> {chosen.every}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="space-y-3 rounded-2xl border border-teal-200 bg-teal-50 p-4">
        <h3 className="text-sm font-bold text-teal-900">Por que assinar pela igreja?</h3>
        <table className="w-full overflow-hidden rounded-xl bg-white text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-900">
              <th scope="col" className="p-2.5 text-left">O que tem</th>
              <th scope="col" className="w-20 p-2 text-center">Plano individual</th>
              <th scope="col" className="w-20 bg-teal-100 p-2 text-center text-teal-900">Plano igreja</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {COMPARISON.map(([feature, single, church]) => (
              <tr key={feature}>
                <th scope="row" className="p-2.5 text-left font-semibold text-slate-700">{feature}</th>
                <td className="p-2 text-center"><Mark has={single} /></td>
                <td className="bg-teal-50 p-2 text-center">{church === 'soon' ? <span className="text-[11px] font-bold text-teal-800">Em breve</span> : <Mark has={church} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="rounded-xl bg-white p-3 text-xs text-slate-600">
          <p className="font-bold text-slate-900">Exemplo por mês</p>
          <p className="mt-1">Louvor com 20 pessoas, mídia com 12 e teatro com 10, sendo que 8 participam de dois grupos.</p>
          <p className="mt-2">Separados: R$ 22,90 + R$ 14,90 + grátis = <strong>R$ 37,80</strong></p>
          <p className="text-teal-800">Igreja: 34 pessoas no plano até 40 = <strong>R$ 34,90</strong></p>
        </div>
        <p className="text-[11px] text-slate-500">
          * Vale para quem entra com a própria conta. Administradores e membros da igreja veem, sem alterar, as escalas, o repertório, a equipe (sem contatos), as indisponibilidades e as faltas dos ministérios, sem os motivos.
        </p>
      </div>
      <p className="text-xs text-slate-500">
        Planos pagos terão {TRIAL_DAYS} dias de teste grátis.
      </p>
      <p className="text-xs text-slate-500">
        {payments
          ? 'O administrador do ministério assina em Configurações, na seção Plano, quando a opção estiver disponível. O valor do período é cobrado à vista pelo Stripe e renova automaticamente; cancele quando quiser. '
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
