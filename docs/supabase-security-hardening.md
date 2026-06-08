# Supabase Security Hardening — Registro de Decisões e Resultados

**Data de execução:** 2026-06-08
**Branch:** `chore/supabase-security-hardening`
**Banco afetado:** produção (Supabase PostgreSQL 17.6, pooler `aws-1-us-east-2.pooler.supabase.com`)

---

## Contexto

O Supabase Security Advisor levantou alertas relacionados a objetos PostGIS instalados no schema `public` e a grants excessivos nas tabelas do app. Este documento registra o processo completo: investigação, backup, migrations aplicadas, resultados validados, pendências residuais e próximos caminhos.

---

## Backup antes da execução

Antes de rodar qualquer migration em produção, foi gerado um backup lógico local:

```
.backups/prod-before-supabase-security-hardening-20260608-130706.dump
Tamanho: 227 KB
Ferramenta: pg_dump 17.10 via Docker (postgres:17-alpine)
Formato: custom (pg_restore compatível)
```

O arquivo está em `.backups/`, ignorado pelo Git (entrada `.backups/` no `.gitignore`).

**Motivo do Docker:** o `pg_dump` local era versão 16 (Ubuntu 24.04). O servidor Supabase roda PostgreSQL 17.6. O pg_dump 16 recusa conexão com servidor 17 (`server version mismatch`). A imagem `postgres:17-alpine` proveu o pg_dump 17.10 compatível.

---

## Migrations aplicadas em produção

### 1. `SupabaseSecurityHardening1780790400000`

**Arquivo:** `src/database/migrations/1780790400000-SupabaseSecurityHardening.ts`
**Executada em:** 2026-06-06

**O que fez:**
- Criou o schema `extensions` (idempotente, prepara para instalação futura de extensões fora de `public`)
- Revogou `EXECUTE` de `public.rls_auto_enable()` de `PUBLIC`, `anon` e `authenticated`
- Tentou revogar `EXECUTE` dos 3 overloads de `public.st_estimatedextent` de `PUBLIC`, `anon` e `authenticated`

**Resultado confirmado:**
- `rls_auto_enable`: grants removidos com sucesso ✅
- `st_estimatedextent` — `PUBLIC`: removido da `information_schema` ✅
- `st_estimatedextent` — `anon`/`authenticated`: **grants persistiram** ⚠️ (ver Causa raiz)

---

### 2. `RevokeRemainingStEstimatedExtentGrants1780876800000`

**Arquivo:** `src/database/migrations/1780876800000-RevokeRemainingStEstimatedExtentGrants.ts`
**Executada em:** 2026-06-08

**O que fez:**
- Loop dinâmico via `pg_proc` + `pg_get_function_identity_arguments`: iterou sobre todos os overloads de `public.st_estimatedextent` encontrados no catálogo
- Para cada overload, emitiu `REVOKE EXECUTE FROM PUBLIC`, `FROM anon`, `FROM authenticated`
- Abordagem robusta: assinaturas schema-qualificadas via OID, inner `BEGIN/EXCEPTION` por iteração

**Resultado confirmado:**
- Migration registrada na tabela `migrations` ✅
- COMMIT alcançado sem erro ✅
- Grants de `anon`/`authenticated`: **persistiram** ⚠️ (ver Causa raiz)

---

### 3. `RevokePublicGrantsOnAppTables1780963200000`

**Arquivo:** `src/database/migrations/1780963200000-RevokePublicGrantsOnAppTables.ts`
**Executada em:** 2026-06-08

**O que fez:**
- Revogou `ALL PRIVILEGES` de `PUBLIC`, `anon` e `authenticated` nas 7 tabelas reais do app:
  `users`, `matches`, `match_players`, `ratings`, `push_tokens`, `alerts`, `migrations`

**Contexto da decisão:**
- Auditoria confirmou que mobile usa Supabase apenas para Auth (`supabase.auth.*`)
- Mobile não contém nenhuma chamada `supabase.from()` em tabelas do app
- Todos os dados trafegam pela API NestJS via Axios com JWT no header
- Backend acessa o banco via TypeORM como `postgres` (owner das tabelas, bypassa RLS)
- Os grants eram resíduo automático do Supabase ao criar tabelas — sem uso legítimo

**Teste confirmatório antes da execução:**
- `BEGIN` + 7 REVOKEs + `SELECT` (zero rows) + `ROLLBACK` — sem nenhum WARNING
- Confirmou que `postgres` é o grantor original dessas tabelas (diferente do PostGIS)

**Resultado validado no Supabase SQL Editor:**

```
SQL 1 — grants públicos nas tabelas do app:
  → 0 linhas ✅

SQL 2 — rowsecurity nas tabelas do app:
  alerts        | t ✅
  match_players | t ✅
  matches       | t ✅
  migrations    | t ✅
  push_tokens   | t ✅
  ratings       | t ✅
  users         | t ✅

SQL 3 — PostGIS funcionando:
  postgis_ok = true ✅

SQL 4 — migration registrada:
  RevokePublicGrantsOnAppTables1780963200000 → mais recente ✅
```

---

## Causa raiz das falhas nos REVOKEs (objetos PostGIS)

### Investigação

Consultando `pg_proc.proacl` e `aclexplode` diretamente no banco de produção via `psql` (Docker):

```
grantor: supabase_admin  (em TODOS os grants de funções PostGIS)
grantees: PUBLIC, supabase_admin, postgres, anon, authenticated, service_role
current_user: postgres
is_supabase_admin_member: false
```

### Explicação

A regra do PostgreSQL para REVOKE é:

> *"A user can only revoke privileges they themselves granted, unless they are a superuser."*

Todos os grants sobre funções PostGIS foram concedidos por `supabase_admin`. O role `postgres` (usado pela conexão da aplicação e pelo TypeORM CLI) **não é membro de `supabase_admin`** e não tem autoridade para revogar esses grants.

Comportamento observado:
- `REVOKE` emite `WARNING: no privileges could be revoked` — **não lança exceção**
- Blocos `DO $$ ... EXCEPTION WHEN undefined_function ...` capturam apenas exceções, não warnings
- A transação faz COMMIT normalmente; a migration é registrada; mas a ACL permanece inalterada

Esse comportamento foi confirmado com testes diretos via psql em transação com `ROLLBACK` (com e sem `CASCADE`) — em ambos os casos os grants persistiram.

**Contraste com as tabelas do app:** as tabelas `users`, `matches`, etc. são owned by `postgres` (grantor original), portanto `REVOKE` funcionou sem nenhum warning, conforme confirmado no teste `BEGIN/ROLLBACK`.

---

## Estado de segurança atual das tabelas do app

| Tabela | Owner | RLS | Grants anon/authenticated | Status |
|---|---|---|---|---|
| `users` | postgres | ✅ ligado | Removidos | ✅ seguro |
| `matches` | postgres | ✅ ligado | Removidos | ✅ seguro |
| `match_players` | postgres | ✅ ligado | Removidos | ✅ seguro |
| `ratings` | postgres | ✅ ligado | Removidos | ✅ seguro |
| `push_tokens` | postgres | ✅ ligado | Removidos | ✅ seguro |
| `alerts` | postgres | ✅ ligado | Removidos | ✅ seguro |
| `migrations` | postgres | ✅ ligado | Removidos | ✅ seguro |

**Defesa em profundidade atingida:** mesmo que RLS seja acidentalmente desabilitado em qualquer tabela do app, `anon` e `authenticated` não têm grants para acessá-la — dois controles independentes.

---

## Alertas residuais (não corrigíveis via `postgres`)

### Alerta 1/2 — `spatial_ref_sys` sem RLS

- **Owner:** `supabase_admin`
- **Tentativa:** `ALTER TABLE public.spatial_ref_sys ENABLE ROW LEVEL SECURITY`
- **Resultado:** `ERROR: 42501: must be owner of table spatial_ref_sys` (testado via psql Docker e confirmado no Supabase SQL Editor)
- **Decisão:** não criar migration — falharia em produção

### Alertas 5/7 — `st_estimatedextent` EXECUTE para `anon`/`authenticated`

- **Owner dos grants:** `supabase_admin`
- **Resultado das migrations:** WARNING silencioso, grants persistem
- **Não é corrigível via `postgres`**

### Alerta 3 — Leaked Password Protection

- Requer ativação manual: Supabase Dashboard → Authentication → Settings → "Leaked Password Protection"
- Disponível apenas nos planos **Pro** e superiores

### Risco prático para o app LFG Volley

| Alerta residual | Objeto | Risco |
|---|---|---|
| `st_estimatedextent` EXECUTE | Função de estatísticas geoespaciais (read-only de `pg_stats`) | **Baixo** — não modifica dados, não expõe dados de usuário, não é usada pelo backend |
| `spatial_ref_sys` sem RLS | Tabela de referência de coordenadas do PostGIS | **Muito baixo** — dados estáticos públicos do padrão EPSG, sem dados de usuário |
| Leaked Password Protection | Auth | **Baixo** — depende do plano; mitigável com política de senha forte no app |

---

## Próximos caminhos para alertas residuais

### 1. Botão "Fix" no Supabase Security Advisor

`Dashboard → Project → Advisors → Security` — se os alertas tiverem botão "Fix", ele executa a correção usando credenciais internas do `supabase_admin`.

### 2. Suporte do Supabase

Abrir ticket solicitando que o time do Supabase revogue EXECUTE de `st_estimatedextent` para `anon`/`authenticated` e habilite RLS em `spatial_ref_sys`. São objetos de responsabilidade deles.

### 3. Migração do PostGIS para o schema `extensions` (longo prazo)

Correção estrutural para os alertas 1 e 2. Requer ambiente de staging. Procedimento completo documentado em `src/database/migrations/1780790400000-SupabaseSecurityHardening.ts` (linhas 199–231):

1. Atualizar `search_path` em `src/config/database.config.ts`:
   ```ts
   extra: { options: '-c search_path=extensions,public' }
   ```
2. Deploy do código com o novo `search_path`
3. Executar no banco: `ALTER EXTENSION postgis SET SCHEMA extensions;`
4. Validar que `ST_DWithin` e `ST_MakePoint` continuam funcionando
5. Nova migration: `ENABLE ROW LEVEL SECURITY ON spatial_ref_sys`

### 4. Leaked Password Protection

Ativar manualmente em: Supabase Dashboard → Authentication → Settings → "Leaked Password Protection" (requer plano Pro).

---

## Migrations registradas no banco (estado final)

```
id | timestamp         | name
---+-------------------+-------------------------------------------------------
10 | 1780963200000     | RevokePublicGrantsOnAppTables1780963200000
 9 | 1780876800000     | RevokeRemainingStEstimatedExtentGrants1780876800000
 8 | 1780790400000     | SupabaseSecurityHardening1780790400000
 7 | 1777909510000     | CreateAlertsTable1777909510000
 6 | 1777847959541     | CreatePushTokensTable1777847959541
 5 | 1777586513695     | CreateRatingsTable1777586513695
 4 | 1777505042380     | CreateMatchPlayersTable1777505042380
 3 | 1777483230186     | CreateMatchesTable1777483230186
 2 | 1777483230185     | EnablePostgis1777483230185
 1 | 1776641746003     | CreateUsersTable1776641746003
```

---

## Commits desta branch

```
f1e188d  docs: document Supabase hardening results
766b8d3  chore: revoke public grants on app tables
d9e006f  docs: document Supabase security hardening results
352a022  chore: revoke remaining PostGIS RPC grants
134580b  chore: ignore local database backups
97e485d  chore: adiciona migration de segurança do Supabase
```
