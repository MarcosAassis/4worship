import React from 'react';
import { CONTACT_EMAIL, PERIODS, PLANS, priceText, SELLER_NAME, TRIAL_DAYS } from '../config/legal';
import { DraftNotice, List, Section, Title } from './parts';

export const Terms: React.FC = () => (
  <div className="space-y-3">
    <Title>Termos de uso</Title>
    <DraftNotice />

    <Section title="1. Quem oferece">
      <p>
        O 4worship é oferecido por {SELLER_NAME}. Contato:{' '}
        <a className="break-all underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </Section>

    <Section title="2. O que o app faz">
      <p>
        Organiza escalas, equipe e repertório de ministérios de louvor. Ao criar a conta ou continuar usando o app,
        você aceita estes termos e a <a className="underline" href="/privacidade">Política de privacidade</a>.
      </p>
    </Section>

    <Section title="3. Sua conta">
      <List
        items={[
          'Informe dados verdadeiros e proteja a sua senha (ou a sua conta Google, se entrar por ela). O que for feito com a sua conta é de sua responsabilidade.',
          'Quem cria um ministério vira administrador e decide quem entra e o papel de cada pessoa.',
          'O código de convite dá acesso aos dados da equipe: envie só para quem deve entrar.',
        ]}
      />
    </Section>

    <Section title="4. Uso correto">
      <List
        items={[
          'Ao cadastrar outra pessoa, tenha a autorização dela.',
          'Não envie conteúdo ilegal, ofensivo ou que desrespeite direitos de terceiros.',
          'Não copie cifras ou letras protegidas por direitos autorais nos campos de texto; use os links.',
          'Não use o app para enviar mensagens não solicitadas, nem tente acessar dados de outros ministérios ou sobrecarregar o serviço.',
        ]}
      />
      <p>Contas que descumprirem estas regras podem ser suspensas.</p>
    </Section>

    <Section title="5. Planos e pagamento">
      <p>
        Os planos valem por ministério e contam as pessoas cadastradas na equipe. Os valores abaixo são preço promocional
        de lançamento e podem mudar, com aviso antes de qualquer novo valor ser cobrado:
      </p>
      <List
        items={PLANS.map((plan) =>
          plan.paid
            ? `${plan.name} (${plan.people}): ${PERIODS.map((period) => priceText(plan, period.id)).join('; ')}.`
            : `${plan.name} (${plan.people}): sem cobrança.`,
        )}
      />
      <p>Nada é cobrado sem a sua contratação. Enquanto a opção de assinar não aparecer no app, nada é cobrado.</p>
      <List
        items={[
          'Quem contrata e paga é o administrador do ministério. Quem entra por convite não paga nada, a não ser que passe a ser administrador e decida assinar.',
          'O pagamento é processado pelo Stripe; os dados do cartão são informados a ele e não ficam no 4worship.',
          'A assinatura pode ser mensal, trimestral (3 meses), semestral (6 meses) ou anual (12 meses), conforme as opções oferecidas no app. O valor de cada período é cobrado à vista, no início dele, e não é parcelado pelo 4worship.',
          'A assinatura renova automaticamente, pelo mesmo período, até ser cancelada.',
          `Há ${TRIAL_DAYS} dias de teste grátis em qualquer período, uma vez por ministério. A forma de pagamento pode ser pedida na contratação e, sem cancelamento até o fim do teste, o valor do período escolhido é cobrado.`,
          'Troca de plano ou de período, feita em Gerenciar assinatura: para um valor maior com o mesmo período ou um período mais longo, vale na hora e a diferença é cobrada na hora, descontado o que ainda não foi usado. Para um valor menor ou um período mais curto, vale no fim do período em curso, sem devolução. Durante o teste grátis, ou antes da primeira cobrança, a troca não antecipa a cobrança: o novo valor é cobrado na data já prevista.',
          'Para cancelar, trocar de plano, de período ou de cartão, quem paga usa Configurações → Plano → Gerenciar assinatura. O cancelamento interrompe a renovação, e o plano vale até o fim do período já pago.',
          'Direito de arrependimento (art. 49 do Código de Defesa do Consumidor): até 7 dias contados da primeira cobrança da assinatura, você pode desistir e receber de volta o que pagou, em qualquer período. Peça pelo e-mail de contato.',
          'Fora desse prazo, não há devolução proporcional de um período já iniciado, salvo quando a lei exigir.',
          'Pagamento atrasado não tira o plano enquanto o Stripe ainda tenta cobrar. Se as tentativas acabarem sem pagamento, o ministério volta ao plano grátis.',
          'No limite do plano, quem já está na equipe continua; apenas não é possível incluir gente nova.',
          'Apagar o ministério cancela a assinatura.',
          'Se quem paga deixar de ser administrador (sair, for removido, mudar de papel ou excluir a conta), a renovação é cancelada no fim do período já pago, e o plano vale até lá. Outro administrador pode assinar com o próprio cartão; a primeira cobrança dele fica para o fim desse período (se faltarem menos de dois dias, é na hora).',
        ]}
      />
    </Section>

    <Section title="6. Disponibilidade">
      <p>
        O serviço está em fase de lançamento: pode ficar fora do ar, demorar ou mudar. E-mails e notificações dependem
        de outros serviços e podem não chegar. Confirme o que for importante e guarde cópia do que não pode ser
        perdido. Nada aqui retira direitos garantidos pela lei.
      </p>
    </Section>

    <Section title="7. Encerramento">
      <p>
        Você pode parar de usar quando quiser e excluir a sua conta pelo próprio app, em Configurações. A Política de
        privacidade explica o que é apagado e o que fica no histórico do ministério.
      </p>
    </Section>

    <Section title="8. Mudanças e lei aplicável">
      <p>
        Se estes termos mudarem, o app pedirá o aceite da nova versão. Vale a lei brasileira; o foro é o definido pelo
        Código de Defesa do Consumidor, quando aplicável.
      </p>
    </Section>
  </div>
);
