# Falta 1 — API

[![CI](https://github.com/JoseBaptistaSjr/lfg-volley-backend/actions/workflows/ci.yml/badge.svg)](https://github.com/JoseBaptistaSjr/lfg-volley-backend/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-20-339933?logo=node.js&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17%20%2B%20PostGIS-4169E1?logo=postgresql&logoColor=white)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue.svg)](LICENSE)

🇺🇸 [Read in English](README.md)

API REST do **Falta 1**, app mobile que ajuda jogadores de vôlei amador a encontrar partidas perto de casa, completar vagas e se avaliar depois do jogo.

**Encontrar → Entrar → Jogar → Avaliar → Repetir.**

> 📱 App mobile: [lfg-volley-mobile](https://github.com/JoseBaptistaSjr/lfg-volley-mobile)

---

## Destaques

- **Vagas sem condição de corrida.** Entrar numa partida aplica um lock pessimista na linha da partida, então requisições simultâneas nunca ultrapassam o limite. Um teste E2E dispara 10 entradas ao mesmo tempo numa partida de 5 vagas, contra um PostgreSQL real, e confirma exatamente 5 jogadores e uma fila de espera ordenada de 1 a 5.
- **Busca geoespacial com PostGIS.** As partidas próximas são encontradas com `ST_DWithin` sobre `geography`, com filtros de raio, nível e status e paginação. Um índice GiST de expressão levou a busca de 212 ms para 22 ms com 200 mil partidas, e um teste garante que o índice continua no plano da query ([medições](docs/performance.md)).
- **Waitlist e quórum automáticos.** Quando um confirmado sai ou é removido, o primeiro da fila é promovido, e a partida alterna entre `OPEN` e `CONFIRMED` conforme o mínimo é atingido ou perdido. Tudo isso acontece numa única transação, e as notificações só saem depois do commit.
- **Ciclo de vida guiado pelo tempo.** Um job agendado cancela partidas que não fecham quórum até o prazo de confirmação e encerra as que já aconteceram. Cada partida é rechecada sob o mesmo lock usado nas entradas.
- **Reputação social em vez de punição.** Sair depois do prazo de cancelamento conta como furo. A partir de 3 furos, o perfil ganha um badge público. As avaliações pós-partida (skill relativa ao nível declarado, mais conduta) são cegas e ficam abertas por 24h.
- **Privacidade por padrão.** A chave Pix e o link do grupo de WhatsApp só são retornados ao organizador e aos jogadores confirmados. O e-mail do organizador nunca é exposto.
- **Notificações push** via Expo Push API, em lotes de 100. Tokens que a Expo reporta como `DeviceNotRegistered` são desativados automaticamente.

## Qualidade

| | |
|---|---|
| **Testes** | 173 testes unitários (services com 88–100% de cobertura de linhas) + 43 testes E2E em PostgreSQL/PostGIS reais |
| **Observabilidade** | Logs JSON estruturados com id de requisição, Sentry para erros inesperados, sem localização ou tokens nos logs |
| **CI** | GitHub Actions: lint, typecheck, testes unitários com cobertura, E2E e build Docker |
| **Docs da API** | OpenAPI/Swagger em `/docs`, documentando o envelope real de resposta `{ data, meta }` |
| **Segurança** | Guard de autenticação global (exceções explícitas com `@Public()`), Helmet, rate limit atrás de proxy, validação com whitelist, sem stack traces nas respostas, RLS no Supabase com grants revogados |
| **Entrega** | Imagem Docker multi-stage (sem root, com healthcheck) e Blueprint do Render |

---

## Arquitetura

```mermaid
flowchart LR
    App["📱 App mobile<br/>Expo / React Native"]
    Auth["Supabase Auth"]
    API["API NestJS<br/>(Render)"]
    DB[("PostgreSQL 17 + PostGIS<br/>(Supabase)")]
    Push["Expo Push API"]
    Job(["Job de ciclo de vida<br/>a cada 5 min"])

    App -- "login (OTP por e-mail + senha)" --> Auth
    App -- "REST + JWT" --> API
    API -- "valida token" --> Auth
    API -- "TypeORM" --> DB
    Job -. "expira / encerra partidas" .-> DB
    API -- "push em lote" --> Push
    Push -. "notificação" .-> App
```

O app nunca acessa o banco diretamente. Toda requisição passa pela API, que valida o JWT do Supabase e segue este pipeline:

`ThrottlerGuard` → `SupabaseAuthGuard` → `ValidationPipe` (whitelist) → controller → service → `TransformResponseInterceptor` (`{ data, meta }`) / `GlobalExceptionFilter`

### Ciclo de vida da partida

```mermaid
stateDiagram-v2
    [*] --> OPEN: organizador cria
    OPEN --> CONFIRMED: mínimo de jogadores atingido
    CONFIRMED --> OPEN: jogador sai / é removido abaixo do mínimo
    OPEN --> CANCELLED: organizador cancela, ou prazo de confirmação vence (job)
    CONFIRMED --> CANCELLED: organizador cancela
    CONFIRMED --> CLOSED: horário da partida passa (job)
    CLOSED --> [*]: janela de avaliação de 24h
```

### Modelo de dados

```mermaid
erDiagram
    USERS ||--o{ MATCHES : organiza
    USERS ||--o{ MATCH_PLAYERS : participa
    MATCHES ||--o{ MATCH_PLAYERS : tem
    MATCHES ||--o{ RATINGS : recebe
    USERS ||--o{ RATINGS : "avalia / é avaliado"
    USERS ||--o{ ALERTS : cria
    USERS ||--o{ PUSH_TOKENS : possui

    USERS {
        uuid id PK "mesmo id do Supabase Auth"
        string name
        enum self_level
        string positions "array"
        int no_show_count
    }
    MATCHES {
        uuid id PK
        enum modality "2x2, 3x3, 4x4, 6x6"
        decimal latitude
        decimal longitude
        timestamptz scheduled_at
        timestamptz confirmation_deadline
        int min_players
        int max_players
        enum status
    }
    MATCH_PLAYERS {
        uuid id PK
        enum status "CONFIRMED, WAITLIST, CANCELLED, REMOVED"
        enum payment_status
        int position "ordem na fila"
    }
    RATINGS {
        uuid id PK
        enum skill_vote "BELOW, BALANCED, ABOVE"
        enum conduct_vote "UP, DOWN"
    }
    ALERTS {
        uuid id PK
        decimal latitude
        decimal longitude
        int radius_km
    }
```

---

## Visão geral da API

Todas as rotas ficam sob `/api/v1` e, exceto `/health`, exigem `Authorization: Bearer <access token do Supabase>`. A referência completa está em **`/docs`**.

| Área | Endpoints |
|---|---|
| Usuários | `GET /users/me` (criado no primeiro acesso) · `PATCH /users/me` · `GET /users/:id/stats` |
| Partidas | `POST /matches` · `GET /matches?latitude&longitude&radius_km&level` · `GET /matches/organized` · `GET /matches/participating` · `GET/PATCH/DELETE /matches/:id` |
| Jogadores | `POST/DELETE /matches/:id/players` (entrar/sair) · `GET /matches/:id/players` · organizador: `PATCH …/:userId/payment`, `DELETE …/:userId`, `PATCH …/:userId/promote` |
| Avaliações | `POST /matches/:id/ratings` · `GET /matches/:id/ratings` (só as que você deu) |
| Alertas | `POST/GET /alerts` · `PATCH/DELETE /alerts/:id` ("me avise de partidas perto daqui") |
| Push | `POST /notifications/token` · `DELETE /notifications/token/:deviceId` |

---

## Como rodar

O backend inteiro roda localmente com um comando, sem nenhuma conta. Você só precisa do Docker:

```bash
docker compose up --build
```

Isso sobe o PostgreSQL + PostGIS e a API, aplica as migrations e carrega os dados de demonstração: 16 jogadores e 6 partidas em São Paulo, cobrindo todos os estados. Os dados são recriados a cada início.

- API: http://localhost:3000/api/v1
- Docs: http://localhost:3000/docs

Para testar no Swagger, chame `GET /api/v1/demo/users`, copie o `id` de um jogador e cole em **Authorize**. Portas ocupadas? `API_PORT=3001 DB_PORT=5435 docker compose up --build`.

> **Modo demo.** O ambiente roda com `AUTH_MODE=demo`, em que o id de um jogador do seed funciona como token, então nenhum projeto Supabase é necessário. Só muda a origem da identidade; o resto da API é o mesmo. A API se recusa a subir nesse modo com `NODE_ENV=production` ([DT-015](docs/technical-decisions.md)).

### Desenvolvimento

```bash
npm install
cp .env.local.example .env
docker compose up -d postgres       # só o banco, na porta 5433
npm run typeorm:run
npm run seed:demo
npm run start:dev
```

Para usar autenticação real, remova `AUTH_MODE=demo` do `.env` e preencha `SUPABASE_URL` e `SUPABASE_ANON_KEY`.

### Variáveis de ambiente

| Variável | Descrição |
|---|---|
| `DATABASE_URL` | Conexão PostgreSQL (no Supabase, use o **Session pooler**) |
| `AUTH_MODE` | `demo` dispensa o Supabase e aceita só os jogadores do seed (recusado em produção) |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` | Projeto Supabase, usado para validar os tokens (fora do modo demo) |
| `NODE_ENV` | `development` ou `production` (ativa SSL e restringe CORS) |
| `APP_PORT` / `PORT` | Porta HTTP (`PORT` tem prioridade, como no Render) |
| `ALLOWED_ORIGINS` | Origens CORS em produção, separadas por vírgula |
| `SWAGGER_ENABLED` | `false` oculta o `/docs` |
| `EXPO_ACCESS_TOKEN` | Opcional; limites maiores na Expo Push API |
| `LOG_LEVEL` / `LOG_PRETTY` | Nível de log e formato legível em desenvolvimento |
| `SENTRY_DSN` | Opcional; ativa o rastreio de erros |

## Testes

```bash
npm test                  # unitários
npm run test:cov          # com cobertura

npm run test:e2e:db       # PostgreSQL/PostGIS descartável na porta 5440 (em memória)
npm run test:e2e          # API completa contra o banco real
npm run test:e2e:db:down
```

A suíte E2E aplica todas as migrations num banco limpo. Depois exercita, de ponta a ponta, a busca geoespacial, entradas concorrentes, a waitlist, mudanças de quórum, furos, o job de ciclo de vida e as avaliações. Só o Supabase Auth é substituído, por um guard de teste. Como trava de segurança, a suíte se recusa a rodar contra qualquer banco cujo nome não termine com `_e2e`.

## Migrations

O `synchronize` fica sempre desligado, e as migrations são aplicadas manualmente.

```bash
npm run typeorm:generate -- src/database/migrations/NomeDaMigration
npm run typeorm:run
npm run typeorm:revert
npm run migration:run:prod   # a partir do build (dist/), usado na imagem Docker
```

## Deploy

Opcional: para ter uma URL pública, a API é publicada como imagem Docker no **Render** pelo Blueprint [`render.yaml`](render.yaml). As migrations são aplicadas manualmente antes de cada deploy. O passo a passo está em [`docs/deploy.md`](docs/deploy.md).

---

## Estrutura

```
src/
├── common/          # guard de auth, decorators, filtro de exceções, interceptor de resposta, enums
├── config/          # banco, Supabase, Swagger, TypeORM CLI
├── database/
│   ├── entities/    # User, Match, MatchPlayer, Rating, Alert, PushToken
│   ├── migrations/  # histórico completo (nunca synchronize)
│   └── seeds/       # seed de demonstração idempotente
└── modules/         # users, matches (+ job de ciclo de vida), match-players, ratings, alerts, notifications
test/                # suítes E2E e utilitários
docs/                # decisões técnicas, deploy, hardening do Supabase
```

## Decisões de engenharia

Cada decisão de arquitetura e de produto fica registrada, com as alternativas consideradas e a justificativa, em [`docs/technical-decisions.md`](docs/technical-decisions.md). Alguns exemplos:

- Supabase Auth em vez de autenticação própria, com validação de token pelo SDK para suportar chaves de assinatura assimétricas.
- Raio com PostGIS sobre colunas `DECIMAL` em vez de Haversine na aplicação.
- Pix manual com checklist do organizador em vez de gateway de pagamento na v1.
- Furo tratado como reputação social, não como punição.
- Job agendado para as mudanças de estado que dependem do tempo.

O hardening do banco feito para o Security Advisor do Supabase (RLS, grants revogados, resíduos do PostGIS) está documentado em [`docs/supabase-security-hardening.md`](docs/supabase-security-hardening.md).

## Workflow assistido por IA, guiado por especificação

O projeto foi construído com o [Claude Code](https://claude.com/claude-code), a partir de uma especificação escrita e sob direção humana:

- **[`CLAUDE.md`](CLAUDE.md)** é a especificação operacional. Reúne as convenções, o schema completo do banco, o contrato da API, um roadmap com critério de pronto por etapa e travas explícitas: nunca rodar migrations, nunca usar `synchronize`, nunca retornar entidades cruas, sem `any`.
- **Decisões vêm antes do código.** Os trade-offs de arquitetura e de produto são definidos e registrados em `docs/technical-decisions.md` antes de qualquer implementação.
- **Uma etapa por branch.** Cada etapa do roadmap tem sua própria branch e pull request. Um humano revisa e faz o merge, e é ele quem executa as migrations nos bancos reais.
- Os prompts estruturados usados em cada etapa do mobile estão no [`PROMPTS.md`](https://github.com/JoseBaptistaSjr/lfg-volley-mobile/blob/main/PROMPTS.md) do repositório mobile.

## Licença

[MIT](LICENSE) © José Baptista
