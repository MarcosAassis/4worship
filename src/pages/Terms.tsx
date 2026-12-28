import React from 'react';
import { CONTACT_EMAIL, PLANS, SELLER_NAME, TRIAL_DAYS } from '../config/legal';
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
          'Informe dados verdadeiros e guarde a sua senha. O que for feito com a sua conta é de sua responsabilidade.',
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
          'Não use o app para enviar mensagens não solicitadas, nem tente acessar dados de outras igrejas ou sobrecarregar o serviço.',
        ]}
      />
      <p>Contas que descumprirem estas regras podem ser suspensas.</p>
    </Section>

    <Section title="5. Planos e pagamento">
      <p>
        <strong>Os planos pagos ainda não estão sendo cobrados.</strong> Os valores anunciados são preço promocional
        de lançamento:
      </p>
      <List items={PLANS.map((plan) => `${plan.name} (${plan.people}): ${plan.price} por mês.`)} />
      <p>
        Os planos pagos têm {TRIAL_DAYS} dias de teste grátis, que valem quando a cobrança começar. Antes disso,
        avisaremos e informaremos as condições de pagamento e cancelamento. Nada é cobrado sem a sua contratação.
      </p>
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
        privacidade explica o que é apagado e o que fica no histórico da igreja.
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
