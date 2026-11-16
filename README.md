# Falta 1 — API

[![CI](https://github.com/JoseBaptistaSjr/lfg-volley-backend/actions/workflows/ci.yml/badge.svg)](https://github.com/JoseBaptistaSjr/lfg-volley-backend/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-20-339933?logo=node.js&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17%20%2B%20PostGIS-4169E1?logo=postgresql&logoColor=white)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

🇧🇷 [Leia em português](README.pt-BR.md)

REST API behind **Falta 1** ("one player short" in Brazilian slang), a mobile app that helps amateur volleyball players find nearby pickup games, fill empty spots and rate each other after playing.

**Find → Join → Play → Rate → Repeat.**

> 📱 Mobile app: [lfg-volley-mobile](https://github.com/JoseBaptistaSjr/lfg-volley-mobile)

---

## Highlights

- **Race-free spot allocation.** Joining a match takes a pessimistic row lock on the match, so concurrent requests can never overbook it. An E2E test fires 10 simultaneous joins at a 5-spot match against a real PostgreSQL and asserts exactly 5 confirmations and a waitlist ordered 1–5.
- **Geospatial search with PostGIS.** Nearby matches are found with `ST_DWithin` over `geography`, with radius, skill-level and status filters plus pagination. A GiST expression index took the query from 212 ms to 22 ms at 200k matches, and a test checks the index stays in the query plan ([measurements](docs/performance.md)).
- **Automatic waitlist and quorum.** When a confirmed player leaves or is removed, the first in line is promoted and the match moves between `OPEN` and `CONFIRMED` as the minimum is reached or lost. All of this happens in a single transaction, and notifications go out only after commit.
- **Time-driven lifecycle.** A scheduled job cancels matches that miss their confirmation deadline and closes matches that have taken place. It re-checks each match under the same lock used by joins.
- **Social reputation instead of punishment.** Leaving after the cancellation deadline counts as a no-show. Three or more no-shows earn a public badge. Post-match ratings (skill relative to the declared level, plus conduct) are blind and open for 24h.
- **Privacy by default.** The Pix payment key and the WhatsApp group link are only returned to the organizer and confirmed players, and the organizer's e-mail is never exposed.
- **Push notifications** through the Expo Push API, in batches of 100. Device tokens reported as `DeviceNotRegistered` are deactivated automatically.

## Quality

| | |
|---|---|
| **Tests** | 173 unit tests (services at 88–100% statement coverage) + 43 E2E tests on real PostgreSQL/PostGIS |
| **Observability** | Structured JSON logs with a request id, Sentry for unexpected errors, no location or tokens in logs |
| **CI** | GitHub Actions: lint, typecheck, unit tests with coverage, E2E, Docker build |
| **API docs** | OpenAPI/Swagger at `/docs`, documenting the actual `{ data, meta }` response envelope |
| **Security** | Global auth guard (explicit `@Public()` opt-out), Helmet, rate limiting behind proxies, whitelist validation, no stack traces in responses, Supabase RLS with revoked grants |
| **Delivery** | Multi-stage Docker image (non-root, healthcheck) and Render Blueprint |

---

## Architecture

```mermaid
flowchart LR
    App["📱 Mobile app<br/>Expo / React Native"]
    Auth["Supabase Auth"]
    API["NestJS API<br/>(Render)"]
    DB[("PostgreSQL 17 + PostGIS<br/>(Supabase)")]
    Push["Expo Push API"]
    Job(["Lifecycle job<br/>every 5 min"])

    App -- "sign in (e-mail OTP + password)" --> Auth
    App -- "REST + JWT" --> API
    API -- "validate token" --> Auth
    API -- "TypeORM" --> DB
    Job -. "expire / close matches" .-> DB
    API -- "batched push" --> Push
    Push -. "notification" .-> App
```

The app never touches the database directly. Every request goes through the API, which validates the Supabase JWT and runs this pipeline:

`ThrottlerGuard` → `SupabaseAuthGuard` → `ValidationPipe` (whitelist) → controller → service → `TransformResponseInterceptor` (`{ data, meta }`) / `GlobalExceptionFilter`

### Match lifecycle

```mermaid
stateDiagram-v2
    [*] --> OPEN: organizer creates
    OPEN --> CONFIRMED: minimum players reached
    CONFIRMED --> OPEN: player leaves / is removed below the minimum
    OPEN --> CANCELLED: organizer cancels, or confirmation deadline passes (job)
    CONFIRMED --> CANCELLED: organizer cancels
    CONFIRMED --> CLOSED: scheduled time passes (job)
    CLOSED --> [*]: 24h rating window
```

### Data model

```mermaid
erDiagram
    USERS ||--o{ MATCHES : organizes
    USERS ||--o{ MATCH_PLAYERS : joins
    MATCHES ||--o{ MATCH_PLAYERS : has
    MATCHES ||--o{ RATINGS : receives
    USERS ||--o{ RATINGS : "rates / is rated"
    USERS ||--o{ ALERTS : creates
    USERS ||--o{ PUSH_TOKENS : owns

    USERS {
        uuid id PK "same id as Supabase Auth"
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
        int position "waitlist order"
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

## API overview

All routes live under `/api/v1` and, except `/health`, require `Authorization: Bearer <Supabase access token>`. The full reference is at **`/docs`**.

| Area | Endpoints |
|---|---|
| Users | `GET /users/me` (created on first access) · `PATCH /users/me` · `GET /users/:id/stats` |
| Matches | `POST /matches` · `GET /matches?latitude&longitude&radius_km&level` · `GET /matches/organized` · `GET /matches/participating` · `GET/PATCH/DELETE /matches/:id` |
| Players | `POST/DELETE /matches/:id/players` (join/leave) · `GET /matches/:id/players` · organizer: `PATCH …/:userId/payment`, `DELETE …/:userId`, `PATCH …/:userId/promote` |
| Ratings | `POST /matches/:id/ratings` · `GET /matches/:id/ratings` (only the ones you gave) |
| Alerts | `POST/GET /alerts` · `PATCH/DELETE /alerts/:id` ("notify me about matches near here") |
| Push | `POST /notifications/token` · `DELETE /notifications/token/:deviceId` |

---

## Getting started

The whole backend runs locally with one command and no accounts. You only need Docker:

```bash
docker compose up --build
```

This starts PostgreSQL + PostGIS and the API, applies the migrations and loads the demo data: 16 players and 6 matches in São Paulo covering every state. The data is recreated on each start.

- API: http://localhost:3000/api/v1
- Docs: http://localhost:3000/docs

To try it in Swagger, call `GET /api/v1/demo/users`, copy a player's `id`, and paste it into **Authorize**. Ports already in use? `API_PORT=3001 DB_PORT=5435 docker compose up --build`.

> **Demo mode.** The stack runs with `AUTH_MODE=demo`, where the id of a seeded player works as the token, so no Supabase project is needed. Only the source of identity changes; the rest of the API is the same. The API refuses to start in this mode with `NODE_ENV=production` ([DT-015](docs/technical-decisions.md)).

### Development

```bash
npm install
cp .env.local.example .env
docker compose up -d postgres       # database only, on :5433
npm run typeorm:run
npm run seed:demo
npm run start:dev
```

For real authentication, remove `AUTH_MODE=demo` from `.env` and set `SUPABASE_URL` and `SUPABASE_ANON_KEY`.

## Tests

```bash
npm test                  # unit tests
npm run test:cov          # with coverage

npm run test:e2e:db       # throwaway PostgreSQL/PostGIS on :5440 (in-memory)
npm run test:e2e          # full API against the real database
npm run test:e2e:db:down
```

The E2E suite applies every migration to a clean database. It then exercises geospatial search, concurrent joins, the waitlist, quorum changes, no-shows, the lifecycle job and ratings end to end. Only Supabase Auth is replaced, by a test guard. As a safety net, the suite refuses to run against any database whose name doesn't end in `_e2e`.

## Deployment

Optional: for a public URL, the API ships as a Docker image to **Render** through the [`render.yaml`](render.yaml) Blueprint. Migrations are applied manually before each deploy. The step-by-step guide (in Portuguese) is in [`docs/deploy.md`](docs/deploy.md).

---

## Project structure

```
src/
├── common/          # auth guard, decorators, exception filter, response interceptor, enums
├── config/          # database, Supabase, Swagger, TypeORM CLI
├── database/
│   ├── entities/    # User, Match, MatchPlayer, Rating, Alert, PushToken
│   ├── migrations/  # full migration history (never synchronize)
│   └── seeds/       # idempotent demo seed
└── modules/         # users, matches (+ lifecycle job), match-players, ratings, alerts, notifications
test/                # E2E suites and helpers
docs/                # technical decisions, deployment, Supabase hardening
```

## Engineering decisions

Every architectural and product decision is recorded with the alternatives considered and the reasoning behind it, in [`docs/technical-decisions.md`](docs/technical-decisions.md) (Portuguese). Some examples:

- Supabase Auth instead of rolling our own, and validating tokens through the SDK so asymmetric signing keys work.
- PostGIS radius queries over plain `DECIMAL` columns instead of in-app Haversine.
- Manual Pix payments with an organizer checklist instead of a payment gateway in v1.
- Social, non-punitive no-show handling.
- A scheduled job for time-based state changes.

The database hardening done for Supabase's security advisor (RLS, revoked grants, PostGIS residue) is documented in [`docs/supabase-security-hardening.md`](docs/supabase-security-hardening.md).

## AI-assisted, spec-driven workflow

This project was built with [Claude Code](https://claude.com/claude-code), working from a written spec and under human direction:

- **[`CLAUDE.md`](CLAUDE.md)** is the operational spec. It holds the conventions, the full database schema, the API contract, a roadmap with acceptance criteria per stage, and explicit guardrails: never run migrations, never use `synchronize`, never return raw entities, no `any`.
- **Decisions come first.** Architecture and product trade-offs are settled and logged in `docs/technical-decisions.md` before any implementation starts.
- **One stage per branch.** Each roadmap stage gets its own branch and pull request. A human reviews and merges, and runs migrations against real databases.
- The structured prompts used for each mobile stage are kept in the mobile repo's [`PROMPTS.md`](https://github.com/JoseBaptistaSjr/lfg-volley-mobile/blob/main/PROMPTS.md).

## License

[MIT](LICENSE) © José Baptista
