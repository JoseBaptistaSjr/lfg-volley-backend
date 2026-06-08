# Falta 1 / LFG Volley — Backend

API REST do aplicativo mobile de matchmaking para vôlei de praia e areia amador. O ciclo central é simples: **Encontrar → Entrar → Jogar → Avaliar → Repetir.**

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
  ├── supabase.auth.*  →  Supabase Auth  (login, token JWT)
  │
  └── axios + JWT      →  API NestJS (este repositório)
                              │
                              ├── SupabaseAuthGuard  (valida JWT em cada request)
                              │
                              └── TypeORM (postgres)  →  PostgreSQL/PostGIS
```

O mobile **nunca acessa o banco diretamente**. Todo acesso a dados passa pela API NestJS, que valida o token Supabase e opera o banco via TypeORM como o role `postgres`.

---

## Funcionalidades implementadas

### Usuários
- `GET /api/v1/users/me` — primeiro acesso cria o perfil (upsert), demais retornam o perfil existente
- `PATCH /api/v1/users/me` — atualização de perfil
- `GET /api/v1/users/:userId/stats` — estatísticas de skill, conduta e no-shows

### Partidas
- `POST /api/v1/matches` — cria partida com validações de modalidade, quórum e datas
- `GET /api/v1/matches` — busca por localização via PostGIS (`ST_DWithin`) com filtros de nível e status
- `GET /api/v1/matches/organized` — partidas organizadas pelo usuário autenticado (paginado)
- `GET /api/v1/matches/participating` — partidas em que o usuário é jogador ativo (paginado)
- `GET /api/v1/matches/:id` — detalhes de uma partida; `pix_key` e `whatsapp_group_url` visíveis apenas para confirmados
- `PATCH /api/v1/matches/:id` — atualização (apenas organizador, apenas status OPEN)
- `DELETE /api/v1/matches/:id` — cancelamento semântico (muda status para CANCELLED, não apaga)

### Jogadores da partida
- `POST /api/v1/matches/:matchId/players` — entrar na partida (lock pessimista, waitlist automática)
- `DELETE /api/v1/matches/:matchId/players` — sair da partida (contabiliza no-show fora do prazo, promove waitlist)
- `GET /api/v1/matches/:matchId/players` — lista de jogadores com status e posição
- `PATCH /api/v1/matches/:matchId/players/:userId/payment` — toggle de pagamento PENDING ↔ PAID (organizador)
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
- **CORS:** aberto em desenvolvimento, restrito por `ALLOWED_ORIGINS` em produção
- **Validação de DTOs:** `ValidationPipe` global com `whitelist` e `forbidNonWhitelisted`
- **RLS habilitado:** todas as tabelas do app têm Row Level Security ligado no banco
- **Grants removidos:** `anon` e `authenticated` não têm acesso direto às tabelas do app
- **Alertas residuais:** objetos PostGIS gerenciados pelo `supabase_admin` — detalhes em [`docs/supabase-security-hardening.md`](docs/supabase-security-hardening.md)

---

## Requisitos

- Node.js >= 20
- npm >= 10
- Projeto no [Supabase](https://supabase.com) com extensão PostGIS habilitada
- (Opcional) PostgreSQL local com PostGIS para desenvolvimento sem Supabase

---

## Variáveis de ambiente

Copie `.env.example` para `.env` e preencha:

```bash
cp .env.example .env
```

| Variável | Descrição |
|---|---|
| `DATABASE_URL` | String de conexão PostgreSQL completa (`postgresql://user:pass@host:5432/db`) |
| `SUPABASE_URL` | URL do projeto Supabase (`https://xxx.supabase.co`) |
| `SUPABASE_ANON_KEY` | Chave anon do Supabase (usada para validar tokens JWT) |
| `NODE_ENV` | `development` ou `production` |
| `APP_PORT` | Porta da API (padrão: `3000`) |
| `API_PREFIX` | Prefixo dos endpoints (padrão: `api/v1`) |
| `ALLOWED_ORIGINS` | Origens permitidas no CORS em produção, separadas por vírgula (deixe vazio para apenas app mobile) |
| `EXPO_ACCESS_TOKEN` | Token da Expo Push API para envio de notificações |

---

## Instalação

```bash
npm install
```

---

## Rodando em desenvolvimento

```bash
npm run start:dev
```

A API ficará disponível em `http://localhost:3000/api/v1`.
Health check: `http://localhost:3000/api/v1/health`.

---

## Build

```bash
npm run build
```

Output gerado em `dist/`.

---

## Produção

```bash
npm run start:prod
```

---

## Testes

```bash
# Unitários
npm test

# Com cobertura
npm run test:cov

# Watch mode
npm run test:watch
```

Os testes unitários ficam ao lado dos arquivos (`*.service.spec.ts`). Erros de rede/banco nos logs durante os testes são esperados — fazem parte dos mocks de caminhos de falha.

---

## Migrations

As migrations são gerenciadas pelo TypeORM CLI. **`synchronize` está desabilitado** — o banco nunca é alterado automaticamente.

```bash
# Gerar migration a partir das mudanças nas entidades
npm run typeorm:generate -- src/database/migrations/NomeDaMigration

# Aplicar migrations pendentes
npm run typeorm:run

# Reverter a última migration aplicada
npm run typeorm:revert
```

> **Atenção:** sempre valide em ambiente de desenvolvimento ou staging antes de rodar `typeorm:run` em produção. Faça backup antes de qualquer migration em produção.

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

docs/
└── supabase-security-hardening.md   # Registro do processo de hardening de segurança
```

---

## Documentação adicional

- [Supabase Security Hardening](docs/supabase-security-hardening.md) — processo de hardening, migrations de segurança aplicadas, alertas residuais e próximos caminhos
