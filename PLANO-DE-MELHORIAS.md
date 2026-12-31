# 4worship: diagnóstico e plano de melhorias

Código analisado: commit `8fd23fd`, em 28/12/2026. Comparado com a análise pública do Louve (`applouve.com.br`).

## 1. Como o código está

**Resumo:** é um protótipo com boas telas. Ainda não é um produto que se possa vender, porque não há banco de dados nem login de verdade.

### Verificações automáticas

| Verificação | Resultado |
|---|---|
| Checagem de tipos | passou |
| Testes (só a busca de músicas) | 15 de 15 |
| Build de produção | passou, cerca de 112 KB de JavaScript compactado |
| Dependências | há atualizações pendentes |

### O que funciona bem

- Telas de início, escalas, equipe, repertório e configurações, em celular e computador, com código de convite e logo do ministério.
- Cifra com mudança de tom, BPM, compasso, tags e observações de arranjo.
- Ordem das músicas no culto, com tom e solista.
- Alerta de conflito ao escalar (data bloqueada, mesmo horário, dia indisponível).
- Busca de músicas no servidor (Spotify, YouTube, Cifra Club), com cache, testes e chaves fora do navegador.
- Modelo de e-mail de convite pronto.

### O que falta para vender

- Banco de dados e contas na nuvem: hoje os dados ficam no navegador, e escalas e músicas novas não são salvas.
- Convite e confirmação de presença que funcionem entre aparelhos diferentes.
- Permissões de líder e músico em todas as telas.
- Revisão de segurança antes de abrir para clientes.

### Outros defeitos

- **Tom:** a transposição altera nomes de partes entre colchetes. Com +2, `[Coro]` vira `[Doro]` e `[Final]` vira `[Ginal]` (testado). Deixa de existir com a mudança das cifras (Fase 0.5).
- **Publicar pela janela da escala:** a janela guarda uma cópia antiga. Uma edição logo depois tende a voltar a escala para rascunho (leitura do código).
- **Convites:** o app avisa que foram enviados mesmo quando algum envio falha.
- **Nova escala:** data fixa em 13/09/2026, já no passado, e textos pré-preenchidos.
- **Disponibilidade:** terça, quinta e sexta não são verificadas.
- **Código sem uso:** `JoinMinistryView.tsx` e `ArchitectureDocsView.tsx` (este descreve um backend que nunca foi feito).

## 2. Comparação com o Louve

| Recurso | 4worship | Louve |
|---|---|---|
| Repertório com cifra e tom | **sim** | não encontrado |
| Confirmação de presença | só na simulação | não encontrado |
| Busca de músicas | **sim** (precisa das chaves) | não encontrado |
| Contas e dados na nuvem | não | sim |
| Escala automática | não | sim, com IA |
| Restrições com período aberto e fechado | só datas bloqueadas | sim |
| Substituição com aprovação | só alerta de recusa | sim |
| Notificação no celular | não | sim (planos maiores) |
| Materiais de estudo | não | sim |
| Histórico e relatórios | só contadores | sim |
| Assinatura e planos | não | sim |
| App nas lojas | não | sim |

Seu ponto forte é o **repertório**. Venda por ele: "a escala já vem com as músicas, o tom e o link da cifra". O concorrente mais próximo nisso é o LouveApp, não o Louve.

## 3. Plano de melhorias

Mantenha React, Vite e Express, sem reescrever as telas. Adicione o **Supabase** (banco, login e arquivos). Isso substitui a sugestão de Expo do plano anterior, que valia para começar do zero.

### Fase 0: preparação (publicada)

1. Revisão de segurança do servidor e da demonstração.
2. Atualizar as dependências.

Até a Fase 1 trazer o login, o envio real de e-mail fica desativado em produção.

### Fase 0.5: cifras pelo Cifra Club (publicada)

O app deixa de exibir e guardar cifras. Cada música terá um botão **Abrir no Cifra Club**.

1. No repertório, trocar o painel de cifra e a mudança de tom pelo botão.
2. No cadastro de música, remover o campo de cifra completa e manter o link do Cifra Club.
3. Usar o mesmo botão na escala, no convite e no e-mail.
4. Sem link cadastrado, o botão abre a pesquisa do Cifra Club com artista e música.
5. Remover o código de transposição que sobrar. O tom de cada música continua sendo registrado.

**Pronto quando:** nenhuma tela mostrar cifra e toda música tiver o botão.

### Fase 0.6: tons relativos maiores e menores (publicada)

Hoje só há tons maiores na lista. Incluir os menores e mostrar a relativa de cada tom.

| Maior | C | Db | D | Eb | E | F | F# | G | Ab | A | Bb | B |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Relativa menor | Am | Bbm | Bm | Cm | C#m | Dm | D#m | Em | Fm | F#m | Gm | G#m |

1. Permitir escolher tom maior ou menor no cadastro da música e na escala.
2. Mostrar a relativa junto do tom, por exemplo **G (relativa: Em)**.
3. No filtro por tom, oferecer os tons menores.

**Pronto quando:** toda música puder ser registrada em tom menor e a relativa aparecer no repertório e na escala.

### Fase 0.7: nova logo (publicada)

Um 4 branco cuja haste termina em uma nota âmbar, sobre fundo em degradê índigo e violeta. Nome em Plus Jakarta Sans 800 (licença OFL).

| Arquivo | Uso |
|---|---|
| `4worship-icone.svg` e `4worship-icone-1024.png` | ícone do app e da aba do navegador |
| `4worship-horizontal-clara.svg` | logo com nome, em fundo claro |
| `4worship-horizontal-escura.svg` | logo com nome, em fundo escuro |
| `4worship-simbolo-uma-cor.svg` | impressos e estampas |

1. Trocar o ícone de nota musical genérico pela logo no login, no menu lateral e nos e-mails.
2. Criar o ícone da aba e do app instalado.
3. Manter a imagem própria de cada ministério onde ela já aparece.
4. Pesquisar o nome e o desenho no INPI antes de vender.

**Pronto quando:** a marca 4worship aparecer igual em todas as telas e no ícone instalado.

### Fase 0.8: abrir e editar músicas no repertório (publicada)

Hoje não dá para editar uma música, nem abrir todos os dados do cadastro. Um erro só se corrige excluindo e cadastrando de novo.

1. Ao tocar em uma música, abrir a ficha com todos os dados: título, artista, tom, BPM, compasso, tags, observações e links do Cifra Club, YouTube e Spotify.
2. Botão **Editar** na ficha, com o formulário já preenchido.
3. Salvar as alterações na mesma música, sem criar uma cópia.
4. Atualizar a música nas escalas futuras, mantendo o tom escolhido para cada culto.
5. Somente líder e administrador editam ou excluem. Músico apenas consulta.

**Pronto quando:** toda informação cadastrada puder ser vista e corrigida. Enquanto a Fase 1 não chegar, a alteração some ao recarregar a página.

### Fase 1: base real (publicada)

1. Tabelas: organizações, membros, cultos, escala, músicas, setlist, indisponibilidades.
2. Login com e-mail e senha, recuperação de senha e convite por código.
3. Regras de acesso no banco, para cada igreja ver só os próprios dados, e papéis de líder e músico.
4. Trocar `localStorage` e dados fictícios por leitura e gravação no banco.

**Pronto quando:** líder e músico, cada um no seu celular, veem a mesma escala, e outra igreja não vê nada.

### Fase 2: fechar o ciclo da escala (publicada, falta o piloto)

1. Link de confirmação que funciona, com código aleatório e validade.
2. Restrições com período de envio.
3. Substituição: pedido, aceite e aprovação.
4. App instalável no celular (PWA) com notificações.
5. Correções de datas e publicação.
6. Motivo de ausência visível só para líder, administrador e a própria pessoa.
7. Registro de falta pelo líder quando alguém não comparece sem avisar.

**Pronto quando:** uma igreja conhecida usar um mês inteiro. **Faça esse piloto antes de cobrar.**

### Fase 3: escala automática (publicada)

Primeiro por regras (função, indisponibilidade, conflito, rodízio justo). IA depois, só para observações em texto livre e para explicar as escolhas.

### Fase 4: vender (etapas A e B publicadas, com a cobrança desligada; falta C)

1. Planos, teste grátis e Stripe, com os limites conferidos no servidor.
2. Termos, privacidade (LGPD), exclusão de conta e página de vendas.
3. Hospedagem paga, backup e monitoramento de erros. O `render.yaml` usa o plano gratuito, que hiberna.

Planos definidos, anunciados como preço promocional de lançamento:

| Plano | Pessoas na equipe | Por mês |
|---|---|---|
| Grátis | até 10 | R$ 0 |
| Até 25 | até 25 | R$ 19,90 |
| Ilimitado | sem limite | R$ 40,00 |

Etapas: A (privacidade, termos, exclusão de conta, página de vendas, registro de erros), B (pagamento e limites no servidor) e C (hospedagem paga e backup).

A igreja do piloto fica isenta de qualquer plano por 12 meses.

Períodos, com cobrança à vista e renovação automática; 14 dias de teste em qualquer período, uma vez por igreja:

| Período | Até 25 | Ilimitado |
|---|---|---|
| Mensal | R$ 19,90 | R$ 40,00 |
| Trimestral | R$ 54,90 | R$ 109,90 |
| Semestral | R$ 104,90 | R$ 209,90 |
| Anual | R$ 199,00 | R$ 399,00 |

Referência do Louve: de R$ 9,99 a R$ 97,99 por mês. Defina o seu preço depois do piloto.

### Fase 5: lojas e extras

Publicar na App Store e no Google Play (o Capacitor reaproveita o código web), e depois materiais, relatórios, metrônomo e WhatsApp.

## 4. Cuidados

- Não copie nome, visual, textos ou código do Louve.
- Cifras e letras têm direitos autorais: o app só oferece o link, sem copiar o conteúdo.
- Confira os termos das APIs do Spotify e do YouTube para uso comercial.
- Dados ligados à religião são sensíveis pela LGPD.

## 5. Time de agentes

As funções estão em `.claude/agents/`.

| Ordem | Agente | Faz |
|---|---|---|
| 1 | `coordenador` | divide a fase em tarefas |
| 2 | `backend` e `frontend` | constroem |
| 3 | `seguranca` e `qa` | revisam e testam |
| 4 | `coordenador` | aprova ou devolve |
| 5 | `pmo` | explica o que foi feito |
| 6 | você | confere e aprova |

Nada vai para o `main` sem a sua aprovação.

## Próximos passos (anotados, ainda não feitos)

Ideias para depois. Nenhuma começa sem pedido.

1. **Panorama de escalas:** números por período (quantas escalas, confirmações e faltas).

Feito: os tipos de ministério (música, teatro, mídia, dança e outros).

### Feito, ainda não publicado

1. **Avisos:** líder e administrador publicam e apagam; o mais recente aparece no Início.
2. **Aniversariantes:** só dia e mês, opcional, com a lista do mês.
3. **Foto de perfil:** opcional, em armazenamento privado.
4. **Metrônomo:** para os ministérios de música e dança.
5. **Indisponibilidades no menu:** atalho direto.

Para publicar: rodar a migração `20261228001300` no Supabase, conferir as 24 linhas do `conferir.sql` e publicar o site. A Política de Privacidade mudou, então todos aceitam os termos de novo.

## Segunda onda de melhorias (publicada)

1. Melhorar a forma de adicionar músicas à escala e ao repertório.
2. Melhorar a tela de escala.

## Ideia anotada: conector para IA (ChatGPT, Claude e outros)

Ainda não aplicado. Fazer depois das fases de layout.

A pessoa liga o 4worship à IA que já usa, por um conector no padrão MCP, faz login uma vez com a conta do 4worship e pede em português (ex.: "quem ainda não confirmou domingo?").

Etapas:
1. Só consultas: escalas, confirmações e repertório.
2. Criar rascunhos, que a liderança revisa e publica no app. A IA nunca publica sozinha.
3. Confirmar presença pela conversa.

Cuidados:
- Mesmas permissões do app (músico não vê rascunho; cada um só o próprio grupo), login autorizado sem entregar a senha e que possa ser cancelado.
- O que a IA consulta vai para a empresa dela: avisar, atualizar a política de privacidade, deixar desligado por padrão e não expor telefone, e-mail nem motivo de ausência.
- Conferir antes de construir as regras e os planos de cada IA. O servidor gratuito "dorme" e atrasa a primeira resposta.

## Igreja: o que falta depois das vagas (arquivo 002300)

- Preços e pagamento do plano de igreja (hoje só o dono do projeto define o plano, pelo SQL Editor).
- Avisar quem pediu para entrar quando o pedido for recusado.
- Unificar o campo antigo "Igreja / congregação" com o nome da igreja.
- Próxima fase: o ministério poder pedir mais vagas à igreja, e o Administrador (ou Membro) da igreja aprovar ou recusar.
- Ideia: API só de leitura para montar painéis (dashboards). Somente nos planos de igreja (o dono decidiu; mostrada como "Em breve" na tabela). Exige chaves por igreja, com revogação e limite de uso, sem dados sensíveis, e revisão de segurança.

## Ordem decidida pelo dono

- Primeiro as fases 2 a 6 do plano de layout; a API de painéis fica por último.
- A ligação com a mesa de som fica de lado.
- Depois do pedido de vagas: panorama de escalas. O conector para IA também fica para o final, junto com a API.

## A fazer (pedido do dono, sem data)

- Paleta de cores (roupa) na escala.
- Histórico de alterações da escala.
- Levar a escala para a agenda do celular (Google Agenda).
- Comentários na escala.
- Roteiro do culto.

## Próximo passo: panorama de escalas em grade (pedido do dono)

- Colunas: as escalas (dia do mês, dia da semana e horário), com rolagem para os lados e a próxima em destaque.
- Linhas: as funções do ministério, com ícone (ministro, violão, guitarra, baixo, bateria e as demais).
- Cada célula: foto e nome de quem está escalado, com um ponto de cor para a resposta (confirmado ou aguardando).
- Célula vazia tem um "+" para escalar ali mesmo (liderança).
- Botão "+ Escala", filtro e troca de ministério no alto.
- Funciona no celular deitado e no computador. Visual do próprio 4worship.
