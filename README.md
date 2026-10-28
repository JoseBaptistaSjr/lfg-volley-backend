# Falta 1 / LFG Volley — Backend

API REST para organizar, encontrar e completar partidas de vôlei.

---

## Sobre o projeto

O **Falta 1** (também chamado LFG Volley — *Looking For Game*) é um aplicativo mobile para matchmaking de vôlei de praia e areia amador. O objetivo é conectar jogadores a partidas próximas com facilidade.

Ciclo central: **Encontrar → Entrar → Jogar → Avaliar → Repetir.**

Este repositório contém o backend: uma API REST construída com NestJS que expõe todos os endpoints consumidos pelo app mobile.

---

## Stack

| Camada | Tecnologia |
|---|---|
| Framework | NestJS 11 + TypeScript |
| ORM | TypeORM 0.3 |
| Banco de dados | PostgreSQL + PostGIS |
| Autenticação | Supabase Auth (JWT) |
| Notificações push | Expo Notifications API |
| Testes | Jest + ts-jest |
| Deploy | Render.com |
| Banco gerenciado | Supabase (PostgreSQL 17) |

---

## Arquitetura

```
App Mobile (Expo)
  │
  ├── supabase.auth.*  →  Supabase Auth      (login, token JWT)
  │
  └── axios + JWT      →  API NestJS          (este repositório)
                              │
                              ├── SupabaseAuthGuard  (valida JWT em cada request)
                              │
                              └── TypeORM (postgres)  →  PostgreSQL + PostGIS
```

O mobile **nunca acessa o banco diretamente**. Todo acesso a dados passa pela API NestJS, que valida o token Supabase e opera o banco via TypeORM como o role `postgres`.

---

## Funcionalidades implementadas

### Usuários
- `GET /api/v1/users/me` — cria o perfil no primeiro acesso (upsert), retorna o perfil nos demais
- `PATCH /api/v1/users/me` — atualização de perfil
- `GET /api/v1/users/:userId/stats` — estatísticas de skill, conduta e no-shows

### Partidas
- `POST /api/v1/matches` — cria partida com validações de modalidade, quórum e datas
- `GET /api/v1/matches` — busca por localização via PostGIS (`ST_DWithin`) com filtros de nível e status
- `GET /api/v1/matches/organized` — partidas organizadas pelo usuário autenticado (paginado)
- `GET /api/v1/matches/participating` — partidas em que o usuário é jogador ativo (paginado)
- `GET /api/v1/matches/:id` — detalhes; `pix_key` e `whatsapp_group_url` visíveis apenas para confirmados
- `PATCH /api/v1/matches/:id` — atualização (somente organizador, somente status OPEN)
- `DELETE /api/v1/matches/:id` — cancelamento semântico (muda status para CANCELLED, não apaga o registro)

### Jogadores da partida
- `POST /api/v1/matches/:matchId/players` — entrar na partida (lock pessimista, waitlist automática)
- `DELETE /api/v1/matches/:matchId/players` — sair da partida (contabiliza no-show fora do prazo, promove waitlist)
- `GET /api/v1/matches/:matchId/players` — lista de jogadores com status e posição
- `PATCH /api/v1/matches/:matchId/players/:userId/payment` — toggle PENDING ↔ PAID (organizador)
- `DELETE /api/v1/matches/:matchId/players/:userId` — remover jogador (organizador, promove waitlist)
- `PATCH /api/v1/matches/:matchId/players/:userId/promote` — promover da waitlist manualmente (organizador)

### Avaliações
- `POST /api/v1/matches/:matchId/ratings` — avaliar jogador (8 validações de permissão e prazo, proteção contra race condition)
- `GET /api/v1/matches/:matchId/ratings` — avaliações dadas pelo usuário autenticado naquela partida (cegas)

### Notificações push
- `POST /api/v1/notifications/token` — registrar dispositivo (upsert por device_id)
- `DELETE /api/v1/notifications/token/:deviceId` — desativar token ao fazer logout

### Alertas de localização
- `POST /api/v1/alerts` — criar alerta de partidas próximas (limite de 5 por usuário)
- `GET /api/v1/alerts` — listar alertas do usuário
- `PATCH /api/v1/alerts/:id` — atualizar alerta
- `DELETE /api/v1/alerts/:id` — remover alerta

### Health check
- `GET /api/v1/health` — endpoint público para monitoramento

---

## Segurança

- **Autenticação global:** `SupabaseAuthGuard` aplicado em todos os endpoints; use `@Public()` para exceções explícitas
- **Rate limiting:** 60 requisições por minuto por IP via `ThrottlerModule`
- **Headers HTTP:** `helmet` configurado no bootstrap
- **CORS:** aberto em desenvolvimento; restrito por `ALLOWED_ORIGINS` em produção
- **Validação de DTOs:** `ValidationPipe` global com `whitelist` e `forbidNonWhitelisted`
- **RLS habilitado:** todas as tabelas do app têm Row Level Security ligado no banco
- **Grants removidos:** `anon` e `authenticated` não têm acesso direto às tabelas do app
- **Alertas residuais do PostGIS:** objetos gerenciados pelo `supabase_admin` — detalhes em [`docs/supabase-security-hardening.md`](docs/supabase-security-hardening.md)

---

## Requisitos

- Node.js >= 20
- npm >= 10
- Projeto no [Supabase](https://supabase.com) com extensão PostGIS habilitada
- (Opcional) PostgreSQL local com PostGIS para desenvolvimento sem Supabase

---

## Variáveis de ambiente

Copie `.env.example` para `.env` e preencha os valores:

```bash
cp .env.example .env
```

| Variável | Descrição |
|---|---|
| `DATABASE_URL` | String de conexão PostgreSQL (`postgresql://user:pass@host:5432/db`) |
| `SUPABASE_URL` | URL do projeto Supabase (`https://xxx.supabase.co`) |
| `SUPABASE_ANON_KEY` | Chave anon do Supabase (usada para validar tokens JWT) |
| `NODE_ENV` | `development` ou `production` |
| `APP_PORT` | Porta da API (padrão: `3000`) |
| `API_PREFIX` | Prefixo dos endpoints (padrão: `api/v1`) |
| `ALLOWED_ORIGINS` | Origens permitidas no CORS em produção, separadas por vírgula |
| `EXPO_ACCESS_TOKEN` | Token da Expo Push API para notificações push |

---

## Setup local com Docker

O Docker Compose sobe um PostgreSQL 17 + PostGIS 3.5 local — mesma versão do Supabase de produção.

```bash
# Subir o banco local
docker compose up -d

# Copiar variáveis de ambiente para desenvolvimento local
cp .env.local.example .env
# Preencha SUPABASE_URL e SUPABASE_ANON_KEY com os valores do seu projeto Supabase

# Instalar dependências
npm install

# Aplicar migrations no banco local
npm run typeorm:run

# Iniciar o servidor
npm run start:dev
```

```bash
# Parar o container (mantém os dados)
docker compose down

# Parar e apagar o banco local completamente
docker compose down -v
```

> **Atenção:** `docker compose down -v` apaga o volume com todos os dados locais. Use apenas quando quiser resetar o ambiente.

---

## Instalação

```bash
npm install
```

---

## Desenvolvimento

```bash
npm run start:dev
```

API disponível em `http://localhost:3000/api/v1`.
Health check: `http://localhost:3000/api/v1/health`.

---

## Build

```bash
npm run build
```

Output gerado em `dist/`.

---

## Documentação da API

Com o servidor rodando, a documentação OpenAPI (Swagger) fica em `http://localhost:3000/docs` e o JSON da especificação em `/docs-json`. Para ocultar, use `SWAGGER_ENABLED=false`.

---

## Testes

```bash
# Unitários (com cobertura)
npm test
npm run test:cov

# E2E: API real + PostgreSQL/PostGIS descartável em Docker (porta 5440)
npm run test:e2e:db       # sobe o banco de teste (dados em memória)
npm run test:e2e
npm run test:e2e:db:down
```

- **Unitários** ficam ao lado dos arquivos testados (`*.spec.ts`). Logs de erro durante a execução são esperados: fazem parte dos mocks de caminhos de falha.
- **E2E** (`test/`) aplicam todas as migrations num banco limpo e exercitam os fluxos completos: busca geoespacial, entrada concorrente com lock pessimista, waitlist, quórum, no-show, ciclo de vida das partidas e avaliações. Apenas o Supabase Auth é substituído por um guard de teste. Por segurança, os E2E se recusam a rodar contra bancos cujo nome não termine com `_e2e`.

O CI (`.github/workflows/ci.yml`) roda lint, typecheck, testes unitários, E2E e o build da imagem Docker a cada push e pull request.

---

## Dados de demonstração

```bash
npm run seed:demo
# Opcional: inscreve seu usuário real (id do Supabase, após o primeiro login)
SEED_USER_ID=<uuid> npm run seed:demo
```

Cria 16 jogadores e 6 partidas em São Paulo cobrindo todos os estados (aberta, confirmada, lotada com waitlist, encerrada com avaliações e cancelada). É idempotente e fica bloqueado com `NODE_ENV=production`.

---

## Docker

```bash
docker build -t falta1-api .
docker run --rm --env-file .env falta1-api npm run migration:run:prod   # migrations
docker run -p 3000:3000 --env-file .env falta1-api
```

Imagem multi-stage, apenas dependências de produção, executada sem root e com healthcheck em `/api/v1/health`.

---

## Migrations

Gerenciadas pelo TypeORM CLI. **`synchronize` permanece desabilitado** — o banco nunca é alterado automaticamente pelo ORM.

```bash
# Gerar migration a partir das mudanças nas entidades
npm run typeorm:generate -- src/database/migrations/NomeDaMigration

# Aplicar migrations pendentes
npm run typeorm:run

# Reverter a última migration aplicada
npm run typeorm:revert
```

> **Atenção:** sempre valide em desenvolvimento ou staging antes de rodar `typeorm:run` em produção. Faça backup local antes de qualquer migration em produção.

---

## Estrutura de pastas

```
src/
├── common/
│   ├── decorators/        # @CurrentUser, @Public
│   ├── filters/           # GlobalExceptionFilter
│   ├── guards/            # SupabaseAuthGuard
│   ├── interceptors/      # TransformResponseInterceptor
│   └── types/
│       └── enums/         # MatchStatus, Modality, PaymentStatus, etc.
├── config/
│   ├── database.config.ts
│   ├── supabase.config.ts
│   └── typeorm-cli.config.ts
├── database/
│   ├── entities/          # User, Match, MatchPlayer, Rating, PushToken, Alert
│   └── migrations/        # Histórico completo de migrations
└── modules/
    ├── alerts/
    ├── match-players/
    ├── matches/
    ├── notifications/
    ├── ratings/
    └── users/

test/                      # Testes E2E e utilitários (app de teste, fixtures)

docs/
├── supabase-security-hardening.md
└── technical-decisions.md
```

---

## Documentação adicional

- [Supabase Security Hardening](docs/supabase-security-hardening.md) — processo completo de hardening, migrations de segurança aplicadas, alertas residuais e próximos caminhos
