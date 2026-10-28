# Deploy — API no Render + banco no Supabase

Guia para colocar a API no ar usando o plano gratuito do Render, apontando para o projeto Supabase de produção (PostgreSQL 17 + PostGIS + Auth).

Tempo estimado: ~20 minutos.

---

## 1. Supabase (banco + Auth)

O projeto de produção já existe (ver [supabase-security-hardening.md](supabase-security-hardening.md)). Confira apenas:

1. **Extensão PostGIS habilitada**: Dashboard → Database → Extensions → `postgis`.
2. **Credenciais da API**: Project Settings → API:
   - `Project URL` → `SUPABASE_URL`
   - `anon public` key → `SUPABASE_ANON_KEY`
3. **String de conexão** → `DATABASE_URL`: Dashboard → **Connect** → **Session pooler**.

> ⚠️ Use a URL do **Session pooler** (`aws-1-us-east-2.pooler.supabase.com:5432`), não a conexão direta. A conexão direta do Supabase é só IPv6 e o Render não tem saída IPv6 — a API não conseguiria conectar.

---

## 2. Migrations

As migrations são aplicadas manualmente, antes do deploy (o app nunca usa `synchronize`).

```bash
# Backup antes de qualquer migration em produção
pg_dump "$DATABASE_URL" -Fc -f .backups/prod-$(date +%Y%m%d-%H%M%S).dump

# Aplicar migrations pendentes (SSL é ativado por NODE_ENV=production)
DATABASE_URL="<session pooler>" NODE_ENV=production npm run typeorm:run
```

Alternativa sem Node local, usando a imagem Docker:

```bash
docker build -t falta1-api .
docker run --rm -e DATABASE_URL="<session pooler>" falta1-api npm run migration:run:prod
```

---

## 3. Render (API)

1. Crie uma conta em [render.com](https://render.com) e conecte o GitHub.
2. **New → Blueprint** → selecione o repositório `lfg-volley-backend`. O Render lê o [`render.yaml`](../render.yaml).
3. Preencha os segredos pedidos: `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `EXPO_ACCESS_TOKEN` (opcional — [expo.dev](https://expo.dev) → Account settings → Access tokens).
4. **Apply**. O Render builda o `Dockerfile` e publica em `https://falta1-api.onrender.com` (ou nome similar).

Verificação:

```bash
curl https://<sua-url>.onrender.com/api/v1/health   # {"data":{"status":"ok"}}
```

E a documentação em `https://<sua-url>.onrender.com/docs`.

A cada push na `main`, o Render faz o deploy automaticamente (`autoDeploy: true`).

---

## 4. Apontar o app mobile para a API

No repositório mobile, defina `EXPO_PUBLIC_API_URL=https://<sua-url>.onrender.com/api/v1` (no `.env` para desenvolvimento e no perfil do EAS para builds — ver o guia de build do mobile).

---

## 5. Dados de demonstração (opcional)

Para recrutadores verem a Home com partidas, aplique o seed de demo em produção. Ele cria 16 jogadores fictícios (sem login) e 6 partidas em São Paulo, é idempotente e só toca nos próprios registros:

```bash
DATABASE_URL="<session pooler>" NODE_ENV=production SEED_FORCE=true npm run seed:demo
# Opcional: inscrever seu usuário real nas partidas abertas
SEED_USER_ID=<seu uuid no Supabase Auth> ...
```

As datas são relativas ao momento da execução — rode de novo antes de uma apresentação para ter partidas futuras.

---

## Limitações do plano gratuito do Render

- A instância **hiberna após ~15 min sem tráfego**; a primeira requisição depois disso leva ~30–60 s. Para uma demo, abra `/api/v1/health` um minuto antes.
- Enquanto hiberna, o job de ciclo de vida das partidas não roda (ver DT-014). As leituras críticas não dependem dele: a listagem filtra partidas passadas e entrar/sair rejeita partidas que já aconteceram.
- 750 horas/mês de instância — suficiente para um serviço 24/7.
