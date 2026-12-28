# 4worship

App de escalas, repertório e busca de músicas para ministério de louvor.

## Local

```bash
npm install
cp .env.example .env.local
npm run dev
```

A API (`/api/...`) sobe junto com o Vite. Não defina `VITE_API_URL` no local.

## Dados de teste

No computador local, repertório e escalas são salvos em `data/dados.json`, criado a partir de `data/dados-iniciais.json`. Para recomeçar, apague o `data/dados.json`. No app publicado isso fica desligado.

## Banco na nuvem (Supabase)

Com `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` preenchidas, o app usa contas e dados no Supabase: nada de dados fictícios e nenhuma senha no navegador. Sem elas, vale o modo de teste local (**Dados de teste**). Como criar o projeto: `supabase/README.md`. Para trazer dados do modo de teste, um líder usa **Configurações > Importar dados.json**.

## Produção (Vercel + Render + Resend)

### 1. Render — API

1. New → Web Service → repositório `MarcosAassis/4worship`.
2. Runtime Node, build `npm install`, start `npm run start`.
3. Health check: `/api/health`.
4. Variáveis:

```
NODE_ENV=production
FRONTEND_URL=https://SEU-APP.vercel.app
ALLOW_VERCEL_PREVIEWS=false
RESEND_API_KEY=re_...
RESEND_FROM_EMAIL=4worship <escalas@seu-dominio.com>
SPOTIFY_CLIENT_ID=...
SPOTIFY_CLIENT_SECRET=...
YOUTUBE_API_KEY=...
```

A URL gerada (ex.: `https://4worship-api.onrender.com`) é a API.

`FRONTEND_URL` é obrigatória: é o endereço que o CORS libera. `ALLOW_VERCEL_PREVIEWS=true` libera qualquer site `*.vercel.app`, inclusive de terceiros; prefira listar os endereços em `ALLOWED_ORIGINS`.

Também dá para usar o blueprint `render.yaml`.

### 2. Vercel — frontend

1. New Project → o mesmo repositório.
2. Framework: Vite. Build: `npm run build`. Output: `dist`.
3. Variável de ambiente (necessária **no build**):

```
VITE_API_URL=https://4worship-api.onrender.com
```

4. Deploy. Copie a URL da Vercel e confirme `FRONTEND_URL` no Render.

### 3. Resend

1. Verifique o domínio em [resend.com/domains](https://resend.com/domains).
2. Crie uma API key e coloque só no Render (`RESEND_API_KEY`).
3. `RESEND_FROM_EMAIL` deve usar o domínio verificado.

**Envio desativado em produção:** enquanto o app não tem login, a API com `NODE_ENV=production` recusa o envio de e-mails (erro `email_disabled`), mesmo com a chave configurada. `/api/health` informa o estado em `emailSending`.

No local, sem chave, os convites entram em modo de teste (não saem de verdade). Com chave, só saem quando o pedido vem de `localhost` na própria máquina.

### 4. Spotify

No [Dashboard](https://developer.spotify.com/dashboard), adicione a URL da Vercel em Redirect URIs.

## Scripts

| Comando | Uso |
|---|---|
| `npm run dev` | Frontend + API local |
| `npm run build` | Build estático (Vercel) |
| `npm start` | Só a API (Render) |
| `npm test` | Testes da busca de músicas e do servidor |
