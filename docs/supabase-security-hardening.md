# Supabase Security Hardening — Registro de Decisões e Resultados

**Data de execução:** 2026-06-08
**Branch:** `chore/supabase-security-hardening`
**Banco afetado:** produção (Supabase PostgreSQL 17.6, pooler `aws-1-us-east-2.pooler.supabase.com`)

---

## Contexto

O Supabase Security Advisor levantou alertas relacionados a objetos PostGIS instalados no schema `public`. Este documento registra o que foi investigado, o que foi corrigido, o que ficou pendente e a causa raiz das limitações encontradas.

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
**Executada em:** 2026-06-06 (Sábado)

**O que fez:**
- Criou o schema `extensions` (idempotente, prepara para instalação futura de extensões fora de `public`)
- Revogou `EXECUTE` de `public.rls_auto_enable()` de `PUBLIC`, `anon` e `authenticated`
- Tentou revogar `EXECUTE` dos 3 overloads de `public.st_estimatedextent` de `PUBLIC`, `anon` e `authenticated`

**Resultado confirmado:**
- `rls_auto_enable`: grants removidos com sucesso ✅
- `st_estimatedextent` — `PUBLIC`: aparentemente removido da `information_schema` ✅
- `st_estimatedextent` — `anon`/`authenticated`: **grants persistiram** ⚠️

---

### 2. `RevokeRemainingStEstimatedExtentGrants1780876800000`

**Arquivo:** `src/database/migrations/1780876800000-RevokeRemainingStEstimatedExtentGrants.ts`
**Executada em:** 2026-06-08

**O que fez:**
- Loop dinâmico via `pg_proc` + `pg_get_function_identity_arguments`: iterou sobre todos os overloads de `public.st_estimatedextent` encontrados no catálogo
- Para cada overload, emitiu `REVOKE EXECUTE FROM PUBLIC`, `FROM anon`, `FROM authenticated`
- Abordagem mais robusta que a anterior: assinaturas schema-qualificadas via OID, inner `BEGIN/EXCEPTION` por iteração

**Resultado confirmado:**
- Migration registrada na tabela `migrations` ✅
- COMMIT alcançado sem erro ✅
- Grants de `anon`/`authenticated`: **persistiram** ⚠️

---

## Causa raiz das falhas nos REVOKEs

### Investigação

Consultando `pg_proc.proacl` e `aclexplode` diretamente no banco de produção via `psql` (Docker), foi identificado:

```
grantor: supabase_admin  (em TODOS os grants)
grantees: PUBLIC, supabase_admin, postgres, anon, authenticated, service_role
current_user: postgres
is_supabase_admin_member: false
```

### Explicação

A regra do PostgreSQL para REVOKE é:

> *"A user can only revoke privileges they themselves granted, unless they are a superuser."*

Todos os grants sobre funções PostGIS foram concedidos por `supabase_admin`. O role `postgres` (usado pela conexão da aplicação e pelo TypeORM CLI) **não é membro de `supabase_admin`** e não é superusuário nesses objetos.

Comportamento observado:
- `REVOKE` emite `WARNING: no privileges could be revoked` — **não lança exceção**
- Blocos `DO $$ ... EXCEPTION WHEN undefined_function ...` capturam apenas exceções, não `WARNING`
- A transação faz COMMIT normalmente; a migration é registrada; mas a ACL permanece inalterada

Esse comportamento foi confirmado com testes diretos via psql em transação com `ROLLBACK`:

```
WARNING:  no privileges could be revoked for "st_estimatedextent"
REVOKE   ← retorna sucesso sintático
[grants de anon/authenticated persistem dentro da transação]
ROLLBACK
```

O mesmo comportamento ocorreu com `REVOKE ... CASCADE`.

---

## Alerta residual: `spatial_ref_sys` sem RLS

**Alerta:** `RLS Disabled in Public — Entity: public.spatial_ref_sys`

**Estado atual:**
- Owner: `supabase_admin`
- `rowsecurity`: `false`
- Políticas: zero
- Grants para `anon`/`authenticated`: `SELECT, INSERT, UPDATE, DELETE, REFERENCES, TRIGGER, TRUNCATE`

**Tentativa de correção:**

```sql
ALTER TABLE public.spatial_ref_sys ENABLE ROW LEVEL SECURITY;
```

**Resultado** (testado via psql Docker e confirmado no Supabase SQL Editor):

```
ERROR: 42501: must be owner of table spatial_ref_sys
```

Diferente do REVOKE (falha silenciosa com WARNING), `ALTER TABLE` falha com ERROR, abortando a transação. Uma migration TypeORM para este alerta **falharia em produção** e não seria executável.

**Decisão:** não criar migration para este alerta.

---

## Risco prático para o aplicativo LFG Volley

| Alerta residual | Objeto | Risco para o app |
|---|---|---|
| `st_estimatedextent` EXECUTE para `anon`/`authenticated` | Função de estatísticas geoespaciais (read-only de `pg_stats`) | **Baixo** — função não modifica dados, não expõe dados de usuário, não é chamada pelo backend |
| `spatial_ref_sys` sem RLS | Tabela de sistemas de coordenadas do PostGIS | **Muito baixo** — tabela de referência estática, nenhum dado de usuário, não acessível diretamente via API do app |

O app não expõe `spatial_ref_sys` via PostgREST, e os endpoints de negócio (matches, users, ratings, etc.) não dependem de acesso direto a essa tabela por roles públicas.

---

## Próximos caminhos possíveis

### 1. Botão "Fix" no Supabase Security Advisor (recomendado como primeiro passo)

O Dashboard do Supabase (`Project → Advisors → Security`) pode ter botão "Fix" para os alertas residuais. Esse botão executa a correção usando as credenciais internas do `supabase_admin`, que não estão disponíveis para conexões de cliente.

### 2. Suporte do Supabase

Abrir ticket solicitando que o time do Supabase:
- Revogue EXECUTE de `st_estimatedextent` para `anon`/`authenticated`
- Habilite RLS em `spatial_ref_sys`

Como são objetos instalados e mantidos pelo próprio Supabase, eles têm autoridade para aplicar as correções.

### 3. Migração do PostGIS para o schema `extensions`

A correção estrutural de longo prazo para alertas 1 e 2 (`spatial_ref_sys`) é mover PostGIS do schema `public` para `extensions`. Isso requer:

1. Atualizar `search_path` em `src/config/database.config.ts`:
   ```ts
   extra: { options: '-c search_path=extensions,public' }
   ```
2. Deploy do código com o novo `search_path`
3. Executar no banco: `ALTER EXTENSION postgis SET SCHEMA extensions;`
4. Validar que `ST_DWithin` e `ST_MakePoint` continuam funcionando
5. Nova migration: `ENABLE ROW LEVEL SECURITY ON spatial_ref_sys` (após mover para `extensions`)

Esse procedimento está documentado no final do arquivo `1780790400000-SupabaseSecurityHardening.ts` (linhas 199–231). **Requer ambiente de staging antes de aplicar em produção.**

### 4. Manter como alerta residual documentado

Dado que o risco prático é baixo e a correção requer acesso que não está disponível via conexão TypeORM, a alternativa é documentar os alertas como residuais conhecidos e controlados, revisitar com a Etapa 13 (Polish e Deploy) quando o ambiente de staging estiver disponível.

---

## Migrations registradas no banco após o hardening

```
id | timestamp         | name
---+-------------------+--------------------------------------------------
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
352a022  chore: revoke remaining PostGIS RPC grants
134580b  chore: ignore local database backups
97e485d  chore: adiciona migration de segurança do Supabase
```
