// O texto descreve o que o código grava hoje. Ao mudar o banco ou um fornecedor, atualize aqui.
import React from 'react';
import { CONTACT_EMAIL, SELLER_NAME } from '../config/legal';
import { DraftNotice, List, Section, Title } from './parts';

export const Privacy: React.FC = () => (
  <div className="space-y-3">
    <Title>Política de privacidade</Title>
    <DraftNotice />

    <Section title="1. Quem cuida dos dados">
      <p>
        {SELLER_NAME} oferece o 4worship. Para qualquer pedido sobre os seus dados (LGPD), escreva para{' '}
        <a className="break-all underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. A liderança de cada
        igreja decide quem cadastra na equipe e o que escreve sobre ela.
      </p>
    </Section>

    <Section title="2. O que guardamos">
      <List
        items={[
          'Conta: nome, e-mail, telefone (opcional) e senha, guardada apenas em forma cifrada (hash) pelo serviço de login.',
          'Igreja e ministério: nome, igreja, cidade, imagem, fuso horário e código de convite.',
          'Equipe: nome, e-mail, telefone, foto (endereço da imagem), instrumentos e papel. A liderança pode cadastrar uma pessoa que ainda não tem conta.',
          'Agenda: disponibilidade, datas em que não pode, motivos e observações que você escrever.',
          'Escalas: funções, confirmações, recusas e motivos, faltas, pedidos de substituição e repertório.',
          'Links de confirmação: guardamos só um resumo (hash) do código.',
          'Notificações: o endereço e as chaves do seu navegador, se você ativar.',
          'E-mails enviados: um resumo (hash) do destinatário, por até um dia, para limitar abusos.',
          'Aceite dos termos: a versão e a data.',
          'Erros do app: mensagem, trecho técnico, caminho da página e versão do app, sem registrar quem foi, por até 30 dias. Textos que pareçam e-mail, número ou código são retirados, mas nomes podem não ser reconhecidos.',
        ]}
      />
      <p>
        Participar de um ministério de louvor revela convicção religiosa, que a LGPD trata como dado sensível. Usamos
        essa informação só para o funcionamento da equipe, com o seu consentimento.
      </p>
      <p>O app não pede dados de pagamento, não mostra anúncios e não usa ferramentas de rastreamento de audiência.</p>
    </Section>

    <Section title="3. Quem vê">
      <p>
        Pessoas de outra igreja não veem os dados da sua. Dentro da equipe, os membros veem as escalas, o repertório e
        o cadastro dos colegas (inclusive e-mail e telefone). Motivos de ausência e faltas de outras pessoas ficam
        visíveis apenas para a liderança. Quem recebe um link de confirmação vê aquele culto e o repertório. Quem
        administra o serviço tem acesso técnico ao banco para manutenção e suporte.
      </p>
    </Section>

    <Section title="4. Para que usamos">
      <p>
        Criar e proteger a conta, montar as escalas, avisar a equipe, corrigir erros e evitar abusos, para prestar o
        serviço que você pediu e cumprir a lei. Não vendemos dados.
      </p>
    </Section>

    <Section title="5. Serviços que recebem dados">
      <List
        items={[
          'Supabase: banco de dados, login e e-mails de confirmação e de senha.',
          'Vercel: hospedagem do site.',
          'Render: servidor que envia convites e notificações e faz a busca de músicas (nos Estados Unidos).',
          'Resend: envio de e-mails (recebe o endereço e o conteúdo da mensagem).',
          'Serviços de notificação do navegador (Google, Apple, Mozilla ou Microsoft), se você ativar os avisos.',
          'Google Fonts: ao abrir o app, o navegador baixa as letras e informa o seu endereço IP ao Google.',
          'Spotify e YouTube: recebem o texto da busca de músicas; ao tocar um vídeo ou abrir um link (inclusive Cifra Club e WhatsApp), vale a política de cada um.',
        ]}
      />
      <p>
        Parte desses serviços fica fora do Brasil, portanto há transferência internacional de dados. Eles também mantêm
        registros técnicos de acesso, como o endereço IP.
      </p>
    </Section>

    <Section title="6. No seu aparelho">
      <p>
        O navegador guarda a sessão de login, o tema escolhido, o último ministério aberto, um código de convite em
        andamento e uma cópia dos arquivos do app para abrir mais rápido. Não usamos cookies de publicidade.
      </p>
    </Section>

    <Section title="7. Exclusão da conta e prazos">
      <p>
        Em Configurações (ou na tela de escolha de ministério), use “Excluir minha conta”. Quem é o único
        administrador de uma igreja precisa antes passar o papel a outra pessoa ou apagar a igreja.
      </p>
      <List
        items={[
          'Apagados: conta, sessões, notificações, aceite dos termos, nome, e-mail, telefone, foto, instrumentos, disponibilidade, motivos, faltas, links, substituições e participação em cultos futuros e rascunhos.',
          'Mantidos sem identificar você, como “Conta excluída”: presença, liderança e voz principal em cultos que já aconteceram.',
          'Continuam na igreja: músicas, cultos e textos. Observações escritas por outras pessoas e cadastros sem conta feitos por outra igreja não são alterados.',
          'O resumo do e-mail usado no limite de envio dura até um dia. Registros e cópias de segurança dos fornecedores seguem os prazos deles.',
        ]}
      />
      <p>
        Enquanto a conta existe, os dados ficam guardados. Se a liderança remover uma pessoa ou apagar a igreja, os
        dados correspondentes são apagados.
      </p>
    </Section>

    <Section title="8. Seus direitos">
      <p>
        Você pode pedir confirmação e acesso, correção, anonimização, bloqueio ou eliminação, portabilidade,
        informação sobre compartilhamento e revogação do consentimento, pelo contato acima. Também pode reclamar à
        Autoridade Nacional de Proteção de Dados (ANPD).
      </p>
    </Section>

    <Section title="9. Menores e mudanças">
      <p>
        Menores de idade devem usar o app com o conhecimento de um responsável. Se esta política mudar, o app pedirá
        um novo aceite.
      </p>
    </Section>
  </div>
);
