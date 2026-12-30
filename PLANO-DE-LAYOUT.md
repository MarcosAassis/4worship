# Plano de melhoria do layout do 4worship

Feito a partir do briefing de layout. Nada foi alterado no app ainda.

## Regras para todas as fases

- Só mudança de tela. Nada no banco (Supabase), no servidor, na cobrança ou nas regras de quem pode o quê.
- Sem integrações novas, sem envio automático e sem recorrência de escalas.
- Identidade do 4worship mantida. Nada copiado do LouveApp (marca, textos, nomes de telas, visual).
- Cada fase é testada em celular e computador, nos temas claro e escuro, como líder e como músico.
- Cada fase só é publicada depois da sua aprovação.

## O que o app já tem hoje

| Item do briefing | Situação |
|---|---|
| Menu com Início, Escalas, Repertório e Equipe | Já existe. Avisos e outras ferramentas ficam no menu lateral |
| Troca de ministério | Já existe (cabeçalho e menu lateral) |
| Aviso mais recente no Início | Já existe, no topo |
| Lista "Próximas escalas" e "Precisa de atenção" no Início | Já existem |
| Botão Nova escala no Início | Já existe |
| Gerar escala automaticamente | Existe na tela Escalas e dentro da escala, **não** no Início |
| Próximas / Anteriores, busca e filtro por situação | Já existem |
| Detalhe da escala em abas | Equipe, Repertório e Informações |
| Roteiro e Histórico da escala | **Não existem** |
| Criação em etapas | Não: hoje é um formulário único e longo |
| Compartilhar no WhatsApp | Existe, **sem prévia** |

## Fases

### Fase 1: Início (o que fazer agora)

1. Botões **Nova escala** e **Gerar escala automaticamente** juntos, em destaque. O segundo só aparece quando há rascunho futuro para preencher.
2. **Precisa de atenção** sobe para logo abaixo dos botões e do aviso.
3. Próximas escalas com data, horário, situação escrita e quantas confirmações faltam.
4. Números e conteúdo secundário vão para baixo.

5. Pedido junto com a fase: **Duplicar escala** para outro dia, já editável. A cópia nasce como rascunho.

**Pronto quando:** abrindo o app no celular, o líder vê a próxima ação sem rolar a tela.

### Fase 2: Lista e detalhe da escala

1. Lista mais enxuta: data, título, horário, situação e progresso ("3 de 5 confirmados").
2. Opção de visualização compacta.
3. No detalhe, abas **Resumo**, **Equipe** e **Repertório**. Resumo reúne data, local, líder, ensaio, observações e progresso.
4. Ação principal (publicar ou confirmar presença) sempre fixa no rodapé.
5. Situação sempre com texto ou ícone, nunca só cor.

**Pronto quando:** líder e músico entendem a escala e confirmam sem procurar o botão.

### Fase 3: Criação da escala em etapas

1. Três etapas: **Detalhes**, **Equipe**, **Músicas** (esta só nos ministérios que usam músicas).
2. Indicador de etapa, botão de voltar e nada se perde ao trocar de etapa.
3. **Salvar** sempre no mesmo lugar.

A escala continua sendo salva como rascunho e publicada depois, como hoje. A etapa de músicas reaproveita o seletor que já existe no detalhe. Se isso exigir mudar a forma de gravar, a etapa fica fora e eu aviso.

**Pronto quando:** dá para criar uma escala no celular, ir e voltar entre etapas e nada sumir.

### Fase 4: Navegação

1. Nome do ministério e seção atual sempre visíveis.
2. Menu lateral organizado por assunto: ministério, comunicação (Avisos), ferramentas e configurações.
3. Barra de baixo do celular com as quatro áreas mais usadas, como hoje.

**Pronto quando:** dá para saber em que ministério e tela se está, e trocar em dois toques.

### Fase 5: Prévia do WhatsApp

1. Ao tocar em **WhatsApp**, abre a prévia da mensagem exatamente como será enviada.
2. Botões **Copiar** e **Abrir no WhatsApp**.
3. Sem opções novas de formato e sem envio automático.

**Pronto quando:** o líder lê a mensagem antes de compartilhar.

### Fase 6: Acabamento

Padronizar títulos, botões, selos de situação e espaçamentos. Revisar contraste, tamanho de toque, foco pelo teclado e telas estreitas.

## Fora deste plano

- **Roteiro** (ordem do culto) e **Histórico** da escala: são funções novas, e precisariam de mudança no banco. Podem entrar depois, se você quiser.
- Visualização em calendário.
