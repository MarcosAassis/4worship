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
        ministério decide quem cadastra na equipe e o que escreve sobre ela.
      </p>
    </Section>

    <Section title="2. O que guardamos">
      <List
        items={[
          'Conta: nome, e-mail, telefone (opcional) e senha, guardada apenas em forma cifrada (hash) pelo serviço de login.',
          'Se você usar “Entrar com Google” ou conectar uma conta Google em Meu perfil: recebemos do Google o seu nome, e-mail, se ele é verificado, um código que identifica a sua conta Google e o endereço da foto do Google. O serviço de login guarda esses dados (o e-mail do Google pode ser diferente do da sua conta); o app não usa nem mostra essa foto. O 4worship não recebe a sua senha do Google e não pede acesso a contatos, agenda ou arquivos. No seu aparelho, a sessão pode guardar o código de acesso temporário entregue pelo Google.',
          'Ministério: nome, igreja, cidade, imagem, fuso horário e código de convite.',
          'Equipe: nome, e-mail, telefone, foto, instrumentos e papel. A liderança pode cadastrar uma pessoa que ainda não tem conta.',
          'Foto de perfil, se você enviar: um quadrado pequeno, gerado no seu aparelho, sem os dados escondidos da foto original (como o local). Fica em armazenamento privado.',
          'Aniversário, se você informar: só o dia e o mês, sem o ano.',
          'Avisos: o texto que a liderança publica para a equipe, com o autor e a data. Cada equipe guarda os 100 mais recentes.',
          'Agenda: disponibilidade, datas em que não pode, motivos e observações que você escrever.',
          'Escalas: funções, confirmações, recusas e motivos, faltas, pedidos de substituição e repertório.',
          'Links de confirmação: guardamos só um resumo (hash) do código.',
          'Notificações: o endereço e as chaves do seu navegador, se você ativar, e o registro de quais lembretes e recados já foram avisados, por cerca de 30 dias, para não repetir.',
          'E-mails enviados: um resumo (hash) do destinatário, por até cerca de 2 dias, para limitar abusos.',
          'Aceite dos termos: a versão e a data.',
          'Assinatura, se o ministério contratar um plano pago: códigos do cliente e da assinatura no Stripe, plano, situação, datas e a conta de quem pagou.',
          'Erros do app: mensagem, trecho técnico, caminho da página e versão do app, por cerca de 30 dias. O identificador da conta não é gravado junto do erro. Textos que pareçam e-mail, número ou código são retirados, mas nomes podem não ser reconhecidos.',
        ]}
      />
      <p>
        Participar de um ministério de louvor revela convicção religiosa, que a LGPD trata como dado sensível. Usamos
        essa informação só para o funcionamento da equipe, com o seu consentimento.
      </p>
      <p>
        Os dados do cartão são informados direto ao Stripe, na página dele: o 4worship não os recebe nem guarda. O app
        não mostra anúncios e não usa ferramentas de rastreamento de audiência.
      </p>
    </Section>

    <Section title="3. Quem vê">
      <p>
        Pessoas de outro ministério não veem os dados do seu. Dentro da equipe, os membros veem as escalas, o repertório, o
        cadastro dos colegas (inclusive e-mail e telefone) e as datas de indisponibilidade deles, mas não os
        motivos. A equipe também vê a sua foto, o dia do seu aniversário e os avisos; a foto e o aniversário só você
        cadastra, e o administrador pode removê-los. Eles valem em todos os ministérios em que você está, inclusive os
        que entrar depois: cada um guarda a própria cópia, que só a equipe dele vê, além da igreja, como explicado abaixo. O que o administrador remove sai
        só daquele ministério, e anotamos isso para não repor sozinho. Nada disso aparece no link de confirmação. Registros antigos de disponibilidade semanal continuam guardados, sem uso. Dentro do ministério, motivos de ausência e faltas de outras pessoas ficam visíveis apenas para a
        liderança. Se o ministério estiver em uma igreja, administradores e membros dela veem as faltas, mas não os motivos. Quem recebe um link de confirmação vê aquele culto e o repertório. Quem
        administra o serviço tem acesso técnico ao banco para manutenção e suporte.
      </p>
      <p>
        Igreja (opcional): um ministério pode fazer parte de uma igreja. Os responsáveis pela igreja veem o nome dela,
        os nomes dos ministérios, as quantidades de pessoas e o nome e o papel de cada responsável. Administradores e
        membros da igreja também podem ver, sem alterar nada, o que há em cada ministério dela: escalas publicadas (data,
        horário, local, líder, escalados, funções e confirmações), ensaios, repertório, nomes, fotos, funções e papéis da
        equipe, datas de indisponibilidade e faltas. Não veem telefones, e-mails, motivos de ausência ou de recusa,
        rascunhos, códigos, notificações nem cobrança. Visualizadores da igreja não veem o que há nos ministérios. O
        acesso vale enquanto o ministério estiver na igreja. Quando o administrador de um ministério pede mais vagas, os
        responsáveis pela igreja veem a quantidade, o recado e o nome de quem pediu. Quando um ministério pede para entrar, quem
        administra a igreja vê o nome dele, quantas pessoas tem e o nome de quem pediu. O convite para ser responsável vale uma vez, por 7
        dias, e guardamos só um resumo (hash) do código, com o papel, a validade e a conta de quem o criou.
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
          'Google, só se você usar “Entrar com Google” ou conectar a conta Google: confirma quem você é e fica sabendo que você entrou no 4worship.',
          'Vercel: hospedagem do site.',
          'Render: servidor que envia as notificações e faz a busca de músicas (nos Estados Unidos).',
          'Resend: envio de e-mails (recebe o endereço e o conteúdo da mensagem).',
          'Stripe, só para quem assina: processa o pagamento (recebe o nome do ministério, o e-mail de quem contrata, códigos internos do ministério e da conta e os dados de pagamento informados na página dele).',
          'Serviços de notificação do navegador (Google, Apple, Mozilla ou Microsoft), se você ativar os avisos.',
          'Google Fonts: ao abrir o app, o navegador baixa as letras e informa o seu endereço IP ao Google.',
          'Spotify, capas dos álbuns: as imagens do repertório e das escalas são carregadas direto dos servidores do Spotify, que recebe o seu endereço IP. Guardamos só o endereço da imagem.',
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
        administrador de um ministério precisa antes passar o papel a outra pessoa ou apagar o ministério.
      </p>
      <List
        items={[
          'Apagados: conta, nome, e-mail, telefone, foto, aniversário, avisos que você publicou nas equipes em que ainda está, instrumentos, disponibilidade, motivos, faltas, links, substituições, notificações, aceite dos termos, participação em cultos futuros e rascunhos, e o registro de login no banco.',
          'Mantidos sem o seu nome: presença, liderança e voz principal em cultos que já aconteceram, como “Conta excluída”.',
          'Os avisos que você publicou em equipes que já deixou continuam, sem o seu nome.',
          'Não são alterados: textos livres (observações e descrições), inclusive nomes digitados neles, nem cadastros sem conta feitos por outro ministério.',
          'A foto pode ser removida a qualquer momento (quando você remove, sai de todos os ministérios) e é apagada ao sair da equipe, ser removido ou excluir a conta. Se a conexão falhar nesse momento, o arquivo, que a equipe deixa de ver, é apagado depois ou a pedido pelo contato acima.',
          'O aniversário sai quando você o remove (de todos os ministérios) ou deixa a equipe. Ao sair da equipe, os avisos que você publicou continuam, como “Ex-integrante”.',
          'O resumo (hash) do e-mail usado no limite de envio dura até cerca de 2 dias.',
          'Assinatura: apagar o ministério a cancela. Se quem paga deixar de ser administrador ou excluir a conta, a renovação é cancelada e pedimos ao Stripe a retirada do cartão e do e-mail. O Stripe mantém os registros de pagamento pelo prazo exigido por lei e pelas regras dele.',
          'O registro de erros dura cerca de 30 dias, sem identificar a conta; a limpeza automática dos textos pode não reconhecer nomes.',
          'Fora do apagamento imediato: registros e cópias de segurança dos provedores (onde o seu e-mail pode permanecer) e os e-mails já enviados, com o histórico no Resend.',
        ]}
      />
      <p>
        Enquanto a conta existe, os dados ficam guardados. Sair de uma equipe, ou ser removido dela pela liderança,
        apaga o cadastro naquele ministério, mas não a conta: para isso, a própria pessoa usa “Excluir minha conta”. Quem
        sai ou é removido aparece como “Ex-integrante” na liderança dos cultos. Se o ministério for apagado, os dados dele
        são apagados.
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
