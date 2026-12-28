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

**Já rodou os arquivos 1 e 2?** Rode só o 3. Ele não apaga dados e pode ser rodado de novo. Se o editor avisar sobre operação destrutiva, é por causa dos comandos `revoke`, que só retiram permissões.

Abra o arquivo, copie **todo** o conteúdo, cole no editor e clique em **Run**. Deve aparecer "Success". Se aparecer erro, pare e peça ajuda antes de continuar. Os arquivos 1 e 2 rodam uma única vez.

**Não rode** o arquivo `seed.sql` na nuvem: são dados inventados, só para testes.

### Conferir

Cole o conteúdo de `supabase/conferir.sql` em uma consulta nova e clique em **Run**. Ele só lê. O esperado são **6 linhas, todas com `ok = true`**. Se alguma vier `false`, não convide ninguém e peça ajuda.

## 3. Ajustar o login

No menu **Authentication**:

1. Em **Sign In / Providers**, deixe **Email** ligado e **Confirm email** ligado. Sem a confirmação, alguém poderia se passar por outra pessoa da equipe.
2. Senha mínima: 8 caracteres.
   - Ligue **Secure password change** (trocar a senha exige login recente).
   - Ligue **Secure email change** (a troca de e-mail é confirmada no endereço antigo e no novo).
   - Ligue a proteção contra senhas vazadas (**Prevent use of leaked passwords**), se o seu plano oferecer.
   - **Não ligue o CAPTCHA** por enquanto: o app ainda não envia a verificação, e ninguém conseguiria entrar.
3. Em **URL Configuration**, coloque o endereço do site em **Site URL** e também em **Redirect URLs**. É para onde os links de confirmação e de nova senha levam.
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

## 5. Quem pode o quê

| | Administrador | Líder | Músico |
|---|---|---|---|
| Ver os dados da própria igreja | sim | sim | sim |
| Cadastrar e editar músicas, cultos e escalas | sim | sim | não |
| Ver e trocar o código de convite | sim | sim | não |
| Mudar o papel de alguém | sim | não | não |
| Própria indisponibilidade e presença | sim | sim | sim |
| Ver dados de outra igreja | não | não | não |

- Quem cria a igreja vira administrador. Quem entra pelo código entra como músico.
- Depois de 10 códigos errados, a conta espera uma hora para tentar de novo.
- Ao remover alguém da equipe, troque o código de convite, senão a pessoa consegue voltar.
- A igreja sempre tem pelo menos um administrador. Para apagar a conta do único administrador, antes passe o papel a outra pessoa ou apague a igreja.
- Cada conta pode criar até 5 ministérios.
- O banco não tem campo para cifras nem letras.

## Testes (para quem desenvolve)

Precisa do Docker ligado. Roda tudo no computador, sem tocar na nuvem:

```bash
npx supabase start
npx supabase db reset
node --test supabase/tests/isolamento.test.mjs
npx supabase stop
```
