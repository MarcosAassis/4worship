# Banco de dados do 4worship (Supabase)

Este guia cria o banco na nuvem. Não precisa saber programar.

> O app passa a usar o banco quando `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` estão preenchidas (passo 4). Sem elas, continua no modo de teste.

## 1. Criar o projeto

1. Entre em <https://supabase.com> e crie uma conta.
2. Clique em **New project**.
3. Nome: `4worship`. Região: **South America (São Paulo)**.
4. Crie uma senha do banco e guarde em um gerenciador de senhas. Ela não vai no app nem no GitHub.
5. Espere o projeto ficar pronto.

## 2. Criar as tabelas e as regras

No menu **SQL Editor**, abra uma consulta nova. Faça isto com cada arquivo, **nesta ordem**:

1. `supabase/migrations/20261228000000_tabelas.sql`
2. `supabase/migrations/20261228000100_regras_de_acesso.sql`
3. `supabase/migrations/20261228000200_correcoes_de_seguranca.sql`
4. `supabase/migrations/20261228000300_fase2.sql`
5. `supabase/migrations/20261228000400_motivos_e_faltas.sql`
6. `supabase/migrations/20261228000500_correcoes_fase2.sql`
7. `supabase/migrations/20261228000600_conta_termos_erros.sql`
8. `supabase/migrations/20261228000700_planos_e_pagamento.sql`
9. `supabase/migrations/20261228000800_periodos_de_cobranca.sql`
10. `supabase/migrations/20261228000900_capa_e_duracao.sql`
11. `supabase/migrations/20261228001000_mudanca_de_funcao.sql`
12. `supabase/migrations/20261228001100_mais_funcoes.sql`
13. `supabase/migrations/20261228001200_tipos_de_ministerio.sql`
14. `supabase/migrations/20261228001300_avisos_aniversarios_fotos.sql`
15. `supabase/migrations/20261228001400_login_com_google.sql`
16. `supabase/migrations/20261228001500_foto_e_aniversario_em_todos.sql`
17. `supabase/migrations/20261228001600_ensaio_da_escala.sql`
18. `supabase/migrations/20261228001700_avisos_no_celular.sql`
19. `supabase/migrations/20261228001800_confirmacao_por_pessoa.sql`
20. `supabase/migrations/20261228001900_rascunho_oculto.sql`
21. `supabase/migrations/20261228002000_sem_periodo_de_restricoes.sql`
22. `supabase/migrations/20261228002100_substituicao_sem_indicar.sql`
23. `supabase/migrations/20261228002200_igreja.sql`
24. `supabase/migrations/20261228002300_igreja_vagas.sql`
25. `supabase/migrations/20261228002400_vagas_sob_medida.sql`
26. `supabase/migrations/20261228002500_planos_da_igreja.sql`
27. `supabase/migrations/20261228002600_igreja_ve_ministerios.sql`
28. `supabase/migrations/20261228002700_pedido_de_vagas.sql`
29. `supabase/migrations/20261228002800_ministro_e_permissoes.sql`
30. `supabase/migrations/20261228002900_ministro_depois_do_inicio.sql`

**Já rodou até o 29 (002800)?** Rode só o 30 (002900) e depois o `conferir.sql` (linha 39). Com ele, o ministro do dia continua mexendo nas músicas depois que o culto começa. Se rodar de novo o 29, rode o 30 em seguida.

**Já rodou até o 28 (002700)?** Rode só o 29 (002800) e depois o `conferir.sql` (linha 38). Ele não apaga registros e pode ser rodado de novo. Com ele, o ministro do dia mexe nas músicas do culto dele e a liderança dá permissões de músicas por pessoa. Enquanto não rodar, o app funciona como antes, sem a tela de permissões. Se algum dia rodar de novo o 10 (000900) ou o 20 (001900), rode o 29 em seguida.

**Já rodou até o 27 (002600)?** Rode só o 28 (002700) e depois o `conferir.sql` (linha 37). Ele não apaga registros e pode ser rodado de novo. Com ele, o ministério pode pedir mais vagas à igreja. Enquanto não rodar, o app funciona, sem o pedido.

**Já rodou até o 26 (002500)?** Rode só o 27 (002600) e depois o `conferir.sql` (linha 36). Ele não apaga registros e pode ser rodado de novo. Com ele, administradores e membros da igreja veem os ministérios dela, só para leitura. Enquanto não rodar, o app funciona, sem essa visão.

**Já rodou até o 23 (002200)?** Rode só o 24 (002300) e depois o `conferir.sql` (linha 35). Ele não apaga registros e pode ser rodado de novo. Com ele a igreja passa a ter vagas, e o ministério que pede para entrar espera a aprovação. Os limites continuam valendo só com a cobrança ligada. Se algum dia rodar de novo o 8 (000700), o 9 (000800) ou o 23 (002200), rode o 24 em seguida.

**Já rodou até o 22 (002100)?** Rode só o 23 (002200) e depois o `conferir.sql` (linha 34). Ele não apaga registros e pode ser rodado de novo. Ele cria a igreja, uma camada opcional acima dos ministérios, sem preço nem limite de pessoas. Enquanto não rodar, o app funciona como antes, sem o que é de igreja.

**Já rodou até o 21 (002000)?** Rode o 22 (002100) e depois o 23.

**Já rodou até o 20 (001900)?** Rode só o 21 (002000) e depois o `conferir.sql`. Ele não apaga registros e pode ser rodado de novo. Com ele acaba o período de restrições: nenhuma data fica trancada e cada pessoa marca ou retira a indisponibilidade quando quiser. Se algum dia rodar de novo o 4 (000300), rode o 21 em seguida. Enquanto não rodar, o app funciona; só as datas de períodos antigos já fechados continuam trancadas no banco.

**Já rodou até o 19 (001800)?** Rode só o 20 (001900) e depois o `conferir.sql`. Ele não apaga registros e pode ser rodado de novo. Com ele, músico não recebe do banco as escalas em rascunho (nem equipe, músicas, respostas e substituições delas); líder e administrador continuam vendo tudo. Ao voltar uma escala para rascunho, ela some para o músico até ser publicada de novo, sem perder nada. Enquanto não rodar, o app funciona e já esconde os rascunhos na tela, mas os dados ainda chegam ao aparelho. Se algum dia rodar de novo o 4 (000300), o 5 (000400) ou o 11 (001000), rode o 20 em seguida. Quem estiver atrás deste passo segue os avisos abaixo e roda o 20 por último.

**Já rodou até o 18 (001700)?** Rode só o 19 (001800) e depois o `conferir.sql`. Ele não apaga registros e pode ser rodado de novo. Com ele, quem está em duas funções na mesma escala confirma ou recusa uma vez só, inclusive pelo link. Enquanto não rodar, o app funciona (dentro dele a resposta já vale para todas as funções), mas o link de confirmação grava só uma delas e a pessoa continua como pendente. Se algum dia rodar de novo o 4 (000300), o 6 (000500), o 11 (001000), o 13 (001200) ou o 17 (001600), rode o 19 em seguida.

**Já rodou até o 17 (001600)?** Rode só o 18 (001700) e depois o `conferir.sql`. Ele não apaga registros e pode ser rodado de novo. Com ele saem as notificações de ensaio marcado, alterado ou cancelado, de recado novo em Avisos e o lembrete na véspera (veja o passo 5). O servidor no Render também precisa estar atualizado. Enquanto não rodar, o app e o servidor funcionam como antes. Quem estiver atrás deste passo segue os avisos abaixo e roda o 18 por último.

**Já rodou até o 16 (001500)?** Rode só o 17 (001600). Ele não apaga registros e pode ser rodado de novo. Com ele, a escala passa a ter dia, horário e local do ensaio, mostrados no app, no convite e na página do link. Enquanto não rodar, o app funciona como antes, sem esses campos. Se algum dia rodar o 11 (001000) ou o 13 (001200) de novo, rode o 17 em seguida. O servidor (convites por e-mail) também precisa estar atualizado. Depois rode o `conferir.sql`. Quem estiver atrás deste passo segue os avisos abaixo e roda o 17 por último.

**Já rodou até o 15 (001400)?** Rode só o 16 (001500). Ele não apaga registros e pode ser rodado de novo. Com ele, a foto e o aniversário de cada pessoa são copiados sozinhos para os outros grupos dela (inclusive os enviados antes e os grupos criados depois), quando ela abre o app, sem repor o que um administrador removeu. Enquanto não rodar, o que a pessoa enviar, trocar ou remover já vale em todos os grupos em que está, mas nada é copiado sozinho. Depois rode o `conferir.sql`.

**Já rodou até o 14 (001300)?** Rode o 15 (001400) e depois o 16. O 15 não apaga registros e pode ser rodado de novo. Ele é necessário para o login com Google: sem ele, quem entra só pelo Google não consegue excluir a conta pelo app. Quem tem senha continua como antes. Se algum dia rodar o 7 (000600) de novo, rode o 15 em seguida. Depois rode o 16 e o `conferir.sql`.

**Já rodou até o 13 (001200)?** Rode só o 14 (001300). Ele não apaga registros e pode ser rodado de novo. Ele cria os avisos, os aniversários (só dia e mês) e a foto de perfil, inclusive o armazenamento **privado** `member-photos` (até 300 KB por arquivo, só JPEG). Enquanto não rodar, o app funciona como antes, sem essas três funções (o metrônomo e o atalho de indisponibilidades não dependem dele). Depois rode o `conferir.sql`.

**Já rodou até o 12 (001100)?** Rode só o 13 (001200). Ele não apaga registros e pode ser rodado de novo. Com ele dá para escolher o tipo do ministério (Música, Teatro, Mídia, Dança ou Outros); os ministérios que já existem ficam como Música. Enquanto não rodar, o app funciona como antes, sem a escolha do tipo, e nada se perde. Se algum dia rodar o 11 ou o 12 de novo, rode o 13 em seguida. O servidor (convites por e-mail) também precisa estar atualizado.

**Já rodou até o 11 (001000)?** Rode o 12 (001100), o 13 e o 14. Ele não apaga registros e pode ser rodado de novo. Ele libera as funções novas (Ministro, Líder, Pastor, Coordenador Musical, Violino, Flauta, Trompete, Iluminação, Fotografia e Vídeo). Enquanto não rodar, o app oferece só as funções antigas e nada se perde. Essas funções servem para a escala: não mudam o que cada pessoa pode fazer no app.

**Já rodou até o 10 (000900)?** Rode só o 11 (001000). Ele não apaga registros e pode ser rodado de novo. Com ele, trocar a função de quem já respondeu volta a presença para pendente e a pessoa é avisada, e o link de confirmação continua valendo. Enquanto não rodar, o app funciona, mas perde: o link enviado antes para de valer quando a função muda (gere outro), o aviso de mudança some ao recarregar e não aparece para a pessoa, não há notificação, e a volta para pendente só acontece quando a troca é feita nesta versão do app. O aviso no celular também exige o servidor atualizado.

**Já rodou até o 9 (000800)?** Rode o 10 (000900) e depois o 11. O 10 acrescenta a capa e a duração das músicas e a gravação segura da ordem do culto, e pode ser rodado de novo. Enquanto não rodar, o app funciona, sem guardar capa e duração e sem a proteção contra duas pessoas mudando a ordem ao mesmo tempo.

**Já rodou até o 8 (000700)?** Rode só o 9 (000800). Ele não apaga registros, pode ser rodado de novo e não liga cobrança nenhuma. Se algum dia rodar o 8 de novo, rode o 9 em seguida.

**Já rodou só os sete primeiros?** Rode o 8 e depois o 9.

Sobre o 7: ele não apaga registros e pode ser rodado de novo. Nomes de líder que já estavam gravados não são alterados. Se o editor avisar sobre operação destrutiva, é por causa dos comandos que retiram permissões, refazem regras ou definem a exclusão de conta. Se algum dia rodar o 4 de novo, rode em seguida o 6 e o 7.

Abra o arquivo, copie **todo** o conteúdo, cole no editor e clique em **Run**. Deve aparecer "Success". Se aparecer erro, pare e peça ajuda antes de continuar. Os arquivos 1 e 2 rodam uma única vez.

**Não rode** o arquivo `seed.sql` na nuvem: são dados inventados, só para testes.

### Conferir

Cole o conteúdo de `supabase/conferir.sql` em uma consulta nova e clique em **Run**. Ele só lê. O esperado são **38 linhas, todas com `ok = true`**. Se alguma vier `false`, não convide ninguém e peça ajuda.

## 3. Ajustar o login

No menu **Authentication**:

1. Em **Sign In / Providers**, deixe **Email** ligado e **Confirm email** ligado. Sem a confirmação, alguém poderia se passar por outra pessoa da equipe.
2. Senha mínima: 8 caracteres.
   - Ligue **Secure password change** (trocar a senha exige login recente).
   - Ligue **Secure email change** (a troca de e-mail é confirmada no endereço antigo e no novo).
   - Ligue a proteção contra senhas vazadas (**Prevent use of leaked passwords**), se o seu plano oferecer.
   - **Não ligue o CAPTCHA** por enquanto: o app ainda não envia a verificação, e ninguém conseguiria entrar.
3. Em **URL Configuration**, coloque o endereço do site em **Site URL** e também em **Redirect URLs**. É para onde os links de confirmação e de nova senha levam.

   **Entrar com Google (opcional).** Em **Sign In / Providers > Google**, ligue o provedor com o Client ID e o Client Secret do Google Cloud (o segredo fica só no painel). No Google Cloud, o endereço de retorno autorizado é o que o Supabase mostra nessa tela. O endereço do site precisa estar em **Redirect URLs** (passo 3). O botão só aparece no app quando o provedor está ligado. Para quem já tem conta poder **conectar o Google** em Configurações (mesmo com outro e-mail), ligue também **Allow manual linking**, nas opções de login do mesmo painel (**Authentication > Sign In / Providers**). Sem ela, o app avisa que o recurso não está ligado.
4. O e-mail que vem pronto no Supabase é só para testes: envia pouco e apenas para quem é da sua conta. Antes de convidar a equipe, configure um **SMTP próprio** (o Resend serve). A senha do SMTP fica só no painel do Supabase.

## 4. Quais chaves vão onde

Pegue os valores no botão **Connect** ou em **Project Settings > API Keys**.

| Valor | Onde colocar |
|---|---|
| Project URL | `VITE_SUPABASE_URL` no site (Vercel) e no seu `.env.local` |
| Chave **publishable** (ou **anon**) | `VITE_SUPABASE_PUBLISHABLE_KEY` no mesmo lugar |
| Chave **secret** (ou **service_role**) | **Em lugar nenhum do app.** Ela ignora todas as regras de acesso |
| Senha do banco | Só no seu gerenciador de senhas |

A chave publishable pode aparecer no navegador: quem protege os dados são as regras do passo 2. Tudo que começa com `VITE_` fica visível para qualquer visitante. Nunca escreva chaves em arquivos enviados ao GitHub.

## 5. Servidor: convites e notificações

No Render, em **Environment**:

| Variável | O que colocar |
|---|---|
| `SUPABASE_URL` | a mesma Project URL |
| `SUPABASE_PUBLISHABLE_KEY` | a mesma chave publishable. Nunca a secret |
| `FRONTEND_URL` | endereço do site. Os links dos convites apontam para ele |
| `RESEND_API_KEY` e `RESEND_FROM_EMAIL` | do Resend, com domínio verificado. Usadas só pela rota de convites do servidor, que o app hoje não chama |
| `EMAIL_DAILY_LIMIT` | opcional, padrão 500 |

Para as **notificações** (opcional):

1. No computador, rode `npx web-push generate-vapid-keys`. Coloque as duas chaves em `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`. A privada é secreta.
2. Em `VAPID_SUBJECT`, coloque `mailto:` seguido do seu e-mail de contato.
3. Invente um texto aleatório com 32 caracteres ou mais (o gerenciador de senhas faz isso) e coloque em `PUSH_SERVER_SECRET`.
4. No **SQL Editor** do Supabase, rode uma vez, com o mesmo texto:

```sql
select private.set_push_secret('cole-aqui-o-mesmo-texto');
```

Depois apague essa consulta do editor. Sem essas variáveis, o app funciona normalmente, só sem notificações.

### Ensaio, recados e lembrete na véspera (arquivo 001700)

Não há passo extra além de rodar o arquivo: ele usa o mesmo `PUSH_SERVER_SECRET`, sem copiar o texto para o banco.

- **Ensaio:** marcado, alterado ou cancelado numa escala publicada que ainda não começou. Avisa os escalados, menos quem mudou. O app espera 45 segundos sem novas edições; se for fechado antes, o banco avisa em até 10 minutos.
- **Avisos:** recado novo avisa a equipe, menos quem publicou.
- **Lembrete:** entre 18:00 e 22:00 da véspera, no fuso da igreja, para os escalados que não recusaram (culto e, em outro dia, ensaio). Cada pessoa recebe uma vez só; um aviso que o serviço de push recusar não é reenviado.
- O banco confere a cada 5 minutos (`pg_cron`) e só chama `https://fourworship.onrender.com` (`pg_net`) quando há o que enviar. No plano gratuito o Render dorme: o primeiro pedido o acorda e, se precisar, o próximo envia.
- Se a linha 29 do `conferir.sql` der `false`, ligue **pg_cron** e **pg_net** em **Database > Extensions** e rode o 001700 de novo.
- Servidor em outro endereço: `select private.set_server_url('https://seu-servidor');` (com `''`, o agendamento para de chamar).

## 6. Quem pode o quê

| | Administrador | Líder | Músico |
|---|---|---|---|
| Ver os dados da própria igreja | sim | sim | sim |
| Ver escalas em rascunho | sim | sim | só o ministro do dia, a dele |
| Cadastrar e editar cultos e equipe das escalas | sim | sim | não |
| Cadastrar e editar músicas | sim | sim | com permissão |
| Montar o repertório das escalas | sim | sim | ministro do dia ou com permissão |
| Excluir ou arquivar músicas | sim | sim | não |
| Dar permissões de músicas | sim | sim | não |
| Ver e trocar o código de convite | sim | sim | não |
| Mudar o papel de alguém | sim | não | não |
| Própria indisponibilidade e presença | sim | sim | sim |
| Ler o motivo de ausência e as faltas dos outros | sim | sim | não |
| Registrar falta | sim | sim | não |
| Abrir e fechar o período de restrições | sim | sim | não |
| Aprovar substituição | sim | sim | não |
| Ver dados de outra igreja | não | não | não |

- **Ministro do dia:** o músico escolhido no culto adiciona, remove e reordena as músicas daquela escala e muda tom, vocal e instruções, mesmo em rascunho (ele vê o culto, a equipe e as músicas). Não publica, não muda o culto nem a equipe e não cadastra música.
- **Permissões por pessoa** (só músico com conta): "cadastrar e editar músicas" (sem excluir nem arquivar) e "montar o repertório das escalas" (só nas publicadas). Acabam quando a pessoa muda de função, sai ou é removida.
- Depois que o culto começa (ou se está concluído), só a liderança mexe nas músicas dele.
- Quem cria a igreja vira administrador. Quem entra pelo código entra como músico.
- Depois de 10 códigos errados, a conta espera uma hora para tentar de novo.
- Ao remover alguém da equipe, troque o código de convite, senão a pessoa consegue voltar.
- A igreja sempre tem pelo menos um administrador. Para apagar a conta do único administrador, antes passe o papel a outra pessoa ou apague a igreja.
- Cada conta pode criar até 5 ministérios.
- **Avisos:** líder e administrador publicam e apagam (até 500 letras; ficam os 100 mais recentes).
- **Aniversário e foto:** cada um informa ou apaga o seu; o administrador pode apagar.
- O banco não tem campo para cifras nem letras.
- **Link de confirmação:** responde sem login, vale para uma pessoa em um culto, até o culto começar (no máximo 90 dias). O banco guarda só um resumo do código.
- **Período de restrições:** depois de fechado, o músico não altera as datas dentro dele; a liderança continua podendo.
- **Substituição:** o escalado pede, o substituto (com conta) aceita, a liderança aprova.
- **E-mails:** até 200 por dia por conta e por igreja; nos primeiros 7 dias, 30. Para o mesmo endereço, 10 por conta e 20 no total (contas novas: 5, somando todas). O servidor ainda tem o teto `EMAIL_DAILY_LIMIT`, e cada conta ou igreja usa no máximo um quinto dele.
- Endereços de site escritos em título, local ou nomes são retirados do e-mail de convite.
- Depois que o culto começa, o músico não muda mais a resposta; a liderança pode. Marcar "não pode" apaga a falta.
- **Fuso:** as datas usam o horário de São Paulo. Para mudar, altere `time_zone` da igreja.

### Igreja

- A igreja é opcional. Cada ministério está em no máximo uma. O administrador do ministério pede para entrar, e um administrador da igreja aprova ou recusa (se for a mesma pessoa, entra direto). Sair é com o administrador do ministério, e o da igreja também pode desligá-lo. Nada é apagado.
- **Vagas:** 10 no plano grátis, 25 ou sem limite. Dentro da igreja, a mesma conta em vários ministérios usa uma vaga só (a do ministério em que entrou primeiro); cadastro sem conta conta um cada. Administradores e membros da igreja podem fixar quantas vagas cada ministério tem; os sem número dividem as livres. Fixar ou aumentar só vale se couber junto com o que os outros já fixaram ou usam, e o total da igreja não cresce além da capacidade, com ou sem número fixo. Só barra gente nova, e só com a cobrança ligada. Ministério com plano pago ou isenção própria nunca fica com menos do que já tinha.
- **Pedir mais vagas:** o administrador do ministério pede de 1 a 1000 vagas, com um recado opcional; um pedido pendente por ministério, que pode ser cancelado. Administradores e membros da igreja aprovam (tudo ou menos) ou recusam; visualizadores só veem. Aprovar fixa o número do ministério (o que já tinha ou usava, mais o concedido) e precisa caber na capacidade. Igreja sem limite não recebe pedidos. Sair da igreja apaga o pedido.
- **Fim da igreja:** se ela era paga ou isenta e é apagada (ou fica sem administrador), cada ministério fica 30 dias sem limite. Sair ou ser desligado não dá prazo.
- O responsável pela igreja não precisa ser de nenhum ministério. Todos veem o nome da igreja, os ministérios, quantas pessoas há e os nomes dos outros responsáveis.
- **Ver o ministério (só leitura):** administradores e membros da igreja (visualizadores não) veem escalas publicadas, ensaios, músicas e repertório, a equipe (nome, foto, funções e papel), as datas de indisponibilidade e as faltas. Não veem telefone, e-mail, motivos, substituições, rascunhos, códigos, links, notificações nem cobrança, e não alteram nada. Vale só enquanto o ministério está ligado à igreja.
- Há três papéis. **Administrador** da igreja: tudo. **Membro**: acompanha, vê o código e pode sair; não convida nem remove ninguém, não muda papéis, não gera código novo e não desliga ministério. **Visualizador**: só vê, sem o código, e pode sair. Quem já viu o código continua sabendo dele: ao rebaixar para visualizador ou remover alguém, gere um código novo.
- Outra pessoa entra por um convite de uso único, válido por 7 dias, já com o papel escolhido. Sempre fica ao menos um administrador; se o último excluir a conta, a igreja é desfeita: cada ministério volta a ser independente, sem perder nada, e os membros e visualizadores da igreja perdem o vínculo. Ninguém é promovido sozinho.
- Códigos errados de igreja e de convite contam juntos: 10 por hora por conta.
- Um administrador da igreja pode cancelar de uma vez os convites de responsável ainda não usados.
- Um administrador da igreja pode apagá-la: cada ministério volta a ser independente, sem perder nada, e o código e os convites deixam de valer.
- Cada conta pode criar até 5 igrejas.

### Plano e isenção da igreja (só o dono do projeto)

Rode no **SQL Editor**. Primeiro, para achar o identificador da igreja:

```sql
select id, name, created_at from public.churches order by name;
```

Depois, um destes comandos (troque o identificador):

```sql
select private.set_church_plan('00000000-0000-0000-0000-000000000000', 'up_to_25'); -- 'free', 'up_to_25' ou 'unlimited'
select private.set_church_exemption('00000000-0000-0000-0000-000000000000', true);  -- isenta, sem prazo e sem limite
```

## 7. Conta, termos e erros

**Excluir a própria conta** (LGPD): a pessoa faz pelo app, entrando de novo com a senha (ou, se a conta não tem senha, com o Google; vale por 5 minutos) e digitando o e-mail dela. Quem é o único administrador de uma igreja precisa antes passar o papel a outra pessoa ou apagar a igreja.

| Apagado | Mantido, sem identificar a pessoa |
|---|---|
| Conta, sessões, notificações, aceite dos termos e auditoria do login no banco | Presença em cultos que já aconteceram, como "Conta excluída" |
| Nome, e-mail, telefone, foto e instrumentos | Liderança e voz principal em cultos passados |
| Disponibilidade, motivos, faltas, links e substituições | Músicas, cultos e textos da igreja |
| Participação em cultos futuros e rascunhos | |

- Sem histórico em culto passado, o cadastro some por inteiro.
- Textos livres escritos por outras pessoas (observações, descrições) e cadastros sem conta feitos por outra igreja com o mesmo e-mail não são alterados.
- O resumo (hash) do e-mail usado no limite de envio dura até cerca de dois dias.
- Os logs da plataforma e os backups do Supabase seguem os prazos do plano contratado. Os e-mails já enviados ficam nas caixas de quem recebeu e no histórico do Resend.
- Ao sair ou ser removida da equipe, a pessoa deixa de aparecer como líder dos cultos: o nome vira "Ex-integrante".
- Se a auditoria não puder ser apagada (linha 14 do `conferir.sql` em `false`), a conta é excluída mesmo assim.

**Fotos de perfil:** o app apaga o arquivo ao remover ou trocar a foto, sair da equipe, remover alguém, excluir a conta ou apagar a igreja. Quem apaga é o próprio aparelho, sem chave secreta: se a internet cair bem nessa hora (ou a conta for apagada pelo painel), o arquivo pode sobrar. A sobra não aparece para a equipe, e o app tenta de novo quando quem a enviou ou a liderança abre o ministério. Ao apagar uma igreja, os arquivos saem depois que a exclusão dá certo, e quem a apagou continua podendo apagá-los. Sobras de uma conta que não existe mais só o dono do projeto apaga. Se o `conferir.sql` der `false` na linha 24, o gatilho que limita os envios (`member_photos_limite`) pode não ter sido criado: peça ajuda. Para listar:

```sql
select name, created_at from storage.objects
where bucket_id = 'member-photos' and name not in (select path from public.member_photos)
order by created_at;
```

Apague os arquivos listados em **Storage > member-photos** (apagar a linha pelo SQL não apaga o arquivo).

**Aceite dos termos:** fica em `terms_acceptances` (versão e data).

**Registro de erros:** só o dono do projeto lê, no **SQL Editor**:

```sql
select * from private.error_log order by created_at desc limit 100;
```

Não guarda quem foi. O banco retira e-mails, números longos, códigos e o que vem depois de `?` ou `#`, mas não reconhece nomes. Guarda até 30 dias e no máximo 2000 registros, com limite por hora. Uma limpeza diária (linha 15 do `conferir.sql`) apaga os vencidos.

## 8. Planos e pagamento (Stripe)

| Plano | Pessoas na equipe | Mensal | Trimestral | Semestral | Anual |
|---|---|---|---|---|---|
| Grátis | até 10 | R$ 0 | R$ 0 | R$ 0 | R$ 0 |
| Até 25 | até 25 | R$ 19,90 | R$ 54,90 | R$ 104,90 | R$ 199,00 |
| Ilimitado | sem limite | R$ 40,00 | R$ 109,90 | R$ 209,90 | R$ 399,00 |

Cada período é cobrado à vista e renova sozinho. Os planos pagos têm 14 dias de teste grátis em qualquer período, uma vez por igreja. Só o administrador assina e paga; só quem paga abre o portal. Convidados não pagam. "Pessoas" são os cadastros da equipe, com ou sem conta; contas excluídas não contam.

Sem as variáveis abaixo, o pagamento fica desligado. Os **limites** têm uma chave separada, que nasce desligada (passo 8.6).

### 8.1 Produtos e preços (modo de teste primeiro)

1. Entre em <https://dashboard.stripe.com> e ligue o **modo de teste** (ou abra uma **Sandbox**).
2. Em **Product catalog**, crie dois produtos: `4worship Até 25` e `4worship Ilimitado`.
3. Em cada produto, crie quatro preços **recorrentes**, moeda **BRL**, com os valores da tabela acima:

   | Período | Intervalo de cobrança no Stripe (*Billing period*) |
   |---|---|
   | Mensal | a cada 1 mês (*Monthly*) |
   | Trimestral | a cada 3 meses (*Every 3 months*) |
   | Semestral | a cada 6 meses (*Every 6 months*) |
   | Anual | a cada 1 ano (*Yearly*) |

   O valor é o total do período (o anual de R$ 199,00 é um preço de R$ 199,00 por ano, não 12 parcelas).
4. Em cada preço, copie o código que começa com `price_` (não o `prod_`).

O servidor confere cada preço (valor, BRL, intervalo, ativo). Um preço errado ou repetido não é oferecido, e o log do Render diz qual variável corrigir.

Não configure o teste grátis no produto: o servidor cuida disso.

### 8.2 Avisos do Stripe (webhook)

Em **Developers > Webhooks** (ou **Workbench > Webhooks**), crie um destino:

- Endereço: `https://fourworship.onrender.com/api/billing/webhook`
- Eventos:
  - `checkout.session.completed`
  - `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`
  - `customer.subscription.paused`, `customer.subscription.resumed`
  - `invoice.created`, `invoice.paid`, `invoice.payment_failed`

Depois de criar, copie o **Signing secret** (`whsec_...`).

### 8.3 Portal do cliente

Não configure a troca de plano no painel: o servidor cria a própria configuração do portal pela API e a usa sempre (a padrão do Stripe encerra o teste grátis e cobra na hora quando alguém troca de plano). Nela:

- dá para atualizar o cartão, ver faturas, cancelar no fim do período e trocar de plano ou período (só entre os preços aprovados pelo servidor, passo 8.5);
- **valor maior** com o mesmo período ou um período mais longo: vale e é cobrado na hora, descontado o que não foi usado;
- **valor menor ou período mais curto:** fica agendado para o fim do período em curso;
- **no teste grátis** (ou antes da primeira cobrança de quem assumiu um período pago): o teste continua e nada é cobrado antes da data prevista.

Se o Stripe recusar essa configuração, o portal abre sem a troca de plano e o log do Render mostra `portal sem troca de plano`. Confira em teste cada caso acima.

**Arrependimento:** os termos dão 7 dias, contados da primeira cobrança, para desistir e receber de volta. O pedido chega por e-mail e o estorno é feito à mão no painel do Stripe.

Em **Settings > Billing > Subscriptions and emails**, escolha o que acontece quando as tentativas de cobrança acabam: **cancelar a assinatura**. Enquanto o Stripe tenta de novo, a igreja mantém o plano.

### 8.4 Banco

No **SQL Editor** do Supabase, rode os arquivos 8 e 9 e depois, com um texto aleatório de 32 caracteres ou mais (diferente do das notificações):

```sql
select private.set_billing_secret('cole-aqui-o-texto');
```

Apague a consulta do editor depois.

### 8.5 Variáveis no Render

| Variável | O que colocar |
|---|---|
| `STRIPE_SECRET_KEY` | **Developers > API keys**, chave secreta (`sk_test_...` no teste) |
| `STRIPE_WEBHOOK_SECRET` | o `whsec_...` do passo 8.2 |
| `STRIPE_PRICE_UP_TO_25` | o `price_...` de R$ 19,90 (mensal) |
| `STRIPE_PRICE_UNLIMITED` | o `price_...` de R$ 40,00 (mensal) |
| `STRIPE_PRICE_UP_TO_25_QUARTERLY` | o `price_...` de R$ 54,90 (3 meses) |
| `STRIPE_PRICE_UP_TO_25_SEMIANNUAL` | o `price_...` de R$ 104,90 (6 meses) |
| `STRIPE_PRICE_UP_TO_25_YEARLY` | o `price_...` de R$ 199,00 (ano) |
| `STRIPE_PRICE_UNLIMITED_QUARTERLY` | o `price_...` de R$ 109,90 (3 meses) |
| `STRIPE_PRICE_UNLIMITED_SEMIANNUAL` | o `price_...` de R$ 209,90 (6 meses) |
| `STRIPE_PRICE_UNLIMITED_YEARLY` | o `price_...` de R$ 399,00 (ano) |
| `BILLING_SERVER_SECRET` | o mesmo texto do passo 8.4 |

Os dois preços mensais são obrigatórios. Os outros seis são opcionais: sem a variável, ou com um preço que não confere, aquele período não aparece no app (a correção leva até 10 minutos para valer, ou reinicie o serviço). Não apague a variável de um preço que ainda tem assinantes: o servidor deixaria de reconhecer o plano das assinaturas novas feitas com ele e das trocas para ele.

`FRONTEND_URL`, `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` (passo 5) também são obrigatórias. Essas chaves ficam só no Render: nunca no Vercel nem no GitHub.

Para conferir, abra `https://fourworship.onrender.com/api/health`: deve aparecer `"billing":true`. Para testar o pagamento, use o cartão `4242 4242 4242 4242`, com uma data futura e qualquer código.

### 8.6 Ligar os limites e isentar a igreja do piloto

Tudo no **SQL Editor**. Primeiro ache o código da igreja do piloto:

```sql
select id, name, church_name, created_at from public.organizations order by created_at;
```

Isente por 12 meses (troque o código) e **só depois** ligue os limites:

```sql
select private.grant_billing_exemption('COLE-O-ID-DA-IGREJA', 12);
select private.set_billing_enforcement(true);
```

Os 12 meses contam do dia em que os limites forem ligados pela primeira vez. Para desligar: `select private.set_billing_enforcement(false);`.

Com os limites ligados, quem já está na equipe continua. Só não entra gente nova (pelo código ou pelo cadastro do líder) acima do plano.

### 8.7 Passar do teste para o real

1. No modo real, crie de novo os produtos, o webhook e o portal, e troque as variáveis `STRIPE_*`.
2. Apague as assinaturas de teste do banco: `delete from private.billing_accounts; delete from private.billing_customers; delete from private.billing_accepted; delete from private.billing_jobs;`
3. Ligue os limites (8.6) só quando quiser cobrar de verdade.

### Cancelamentos automáticos

- **Igreja apagada:** a assinatura é cancelada na hora em que o servidor processa a fila (no aviso seguinte do Stripe, ao subir ou de hora em hora).
- **Quem paga deixa de ser administrador** (sai, é removido, é rebaixado ou exclui a conta): a renovação é cancelada no fim do período já pago, e o cartão e o e-mail saem do Stripe. O plano vale até lá. Outro administrador pode assinar já, com o próprio cartão; a primeira cobrança fica para o fim daquele período (se faltarem menos de dois dias, é na hora).
- **Quem abre o pagamento, deixa de ser administrador e conclui:** a assinatura é cancelada e o valor cobrado é estornado sozinho. Se o estorno falhar, o log do Render mostra `ESTORNO PENDENTE`.
- Nos demais casos nenhum valor é devolvido sozinho: estornos são feitos no painel do Stripe.
- Para ver o que está na fila: `select * from private.billing_jobs;`

## Testes (para quem desenvolve)

Precisa do Docker ligado. Roda tudo no computador, sem tocar na nuvem:

```bash
npx supabase start
npx supabase db reset
node --test supabase/tests/*.test.mjs
npx tsx --test supabase/tests/servidor.test.ts
npx tsx --test supabase/tests/pagamento.test.ts
npx supabase stop
```

### Vagas sob medida (arquivo 002400)

Para dar a uma igreja um número próprio de vagas: `select private.set_church_seats(id, 40) from public.churches where name = 'NOME';`.
Para voltar ao plano ou à isenção, use `null` no lugar do número.

### Planos da igreja (arquivo 002500)

`free` (10), `up_to_25`, `up_to_40`, `up_to_50`, `up_to_60` e `unlimited`. Rode depois do 002400:
`select private.set_church_plan(id, 'up_to_40') from public.churches where name = 'NOME';`
