# LFG Volley — Backend (NestJS)

## Visão do Produto

App mobile de matchmaking (LFG) para vôlei amador. Conecta jogadores a partidas próximas com avaliação de skill e conduta. Ciclo core: **Encontrar → Entrar → Jogar → Avaliar → Repetir.**

## Stack

| Camada       | Tecnologia                           |
| ------------ | ------------------------------------ |
| Runtime      | NestJS + TypeORM                     |
| Banco        | PostgreSQL + PostGIS                 |
| Auth         | Supabase Auth (Google/Apple sign-in) |
| Notificações | Expo Notifications (push via API)    |
| Deploy       | Render.com                           |
| Deploy DB    | Supabase (PostgreSQL gerenciado)     |

## Convenções de Código

- **Idioma do código**: Inglês (variáveis, funções, classes, tabelas, colunas, endpoints).
- **Comentários e docs**: Português (PT-BR).
- **Nomenclatura**:
  - Entidades/classes: `PascalCase` → `MatchPlayer`
  - Arquivos de entity: singular kebab-case → `match-player.entity.ts`, `user.entity.ts`, `match.entity.ts`
  - Variáveis/funções: `camelCase` → `findNearbyMatches()`
  - Tabelas: `snake_case` plural → `match_players`
  - Colunas: `snake_case` → `created_at`
  - Endpoints: `kebab-case` plural → `/api/v1/matches`, `/api/v1/match-players`
  - Enums: `UPPER_SNAKE_CASE` → `MatchStatus.CONFIRMED`. Arquivo dedicado por domínio em `src/common/types/enums/` (ex: `match.enums.ts`, `user.enums.ts`). Enums usados por mais de um módulo ficam aqui — nunca dentro da entity.
  - DTOs: sufixo descritivo → `CreateMatchDto`, `UpdateMatchDto`, `MatchResponseDto`. Todo endpoint retorna um ResponseDto, nunca a entity diretamente.
- **Versionamento de API**: prefixo `/api/v1/`.
- **Commits**: Conventional Commits em português → `feat: adiciona criação de partida`.
- **Testes**: Jest (padrão do NestJS). Cada módulo deve ter pelo menos testes unitários do service (`*.service.spec.ts`). Arquivos de teste ficam ao lado do arquivo testado.
- **ESLint/Prettier**: Manter a configuração padrão gerada pelo NestJS. Não customizar na v1.

## Estrutura de Pastas

```
src/
├── common/
│   ├── decorators/        # Decorators customizados (@CurrentUser, etc.)
│   ├── filters/           # Exception filters globais
│   ├── guards/            # Guards de auth e roles
│   ├── interceptors/      # Logging, transformação de resposta
│   ├── pipes/             # Validação customizada
│   └── types/             # Tipos e interfaces compartilhados
│       └── enums/         # Enums do domínio (match.enums.ts, user.enums.ts)
├── config/                # Configurações (database.config.ts, supabase.config.ts, etc.)
├── modules/
│   ├── auth/              # Autenticação via Supabase
│   ├── users/             # Perfil do jogador
│   ├── matches/           # CRUD de partidas + lógica de vagas/waitlist
│   ├── ratings/           # Avaliações pós-partida
│   ├── notifications/     # Push notifications via Expo
│   └── alerts/            # Sistema "Me Avise" (partida perto de mim)
├── database/
│   ├── entities/          # Entidades TypeORM
│   ├── migrations/        # Migrations (criadas pelo Claude Code, executadas pelo dev)
│   └── seeds/             # Seeds (criados pelo Claude Code, executados pelo dev)
├── app.module.ts
└── main.ts
```

## Estrutura Interna de Cada Módulo

```
modules/matches/
├── dto/
│   ├── create-match.dto.ts
│   ├── update-match.dto.ts
│   └── match-response.dto.ts
├── matches.controller.ts
├── matches.service.ts
├── matches.service.spec.ts
└── matches.module.ts
```

## Schema do Banco (V1)

> **Nota**: Todas as tabelas herdam `id` (UUID PK), `created_at` e `updated_at` (TIMESTAMPTZ) do `AbstractEntity`. Os campos herdados estão listados nas tabelas abaixo para referência completa do schema.

### users
| Coluna          | Tipo                                          | Notas                        |
| --------------- | --------------------------------------------- | ---------------------------- |
| id              | UUID (PK)                                     | Mesmo ID do Supabase Auth    |
| email           | VARCHAR                                       | Único                        |
| name            | VARCHAR                                       |                              |
| avatar_url      | VARCHAR (nullable)                            |                              |
| city            | VARCHAR (nullable)                            | Preenchido no onboarding     |
| self_level      | ENUM('BEGINNER','INTERMEDIATE','ADVANCED') (nullable) | Preenchido no onboarding     |
| positions       | VARCHAR[] (array, nullable)                   | PostgreSQL array nativo (`@Column({ type: 'varchar', array: true, nullable: true })`). Valores válidos: `'setter'`, `'opposite'`, `'outside_hitter'`, `'middle_blocker'`, `'libero'`. Preenchido no onboarding |
| no_show_count   | INT (default 0)                               | Contador de furos            |
| created_at      | TIMESTAMPTZ                                   |                              |
| updated_at      | TIMESTAMPTZ                                   |                              |

> **Fluxo de criação**: O registro em `users` é criado no primeiro login. O frontend autentica via Supabase Auth → envia o token JWT ao backend → backend valida o token e extrai `sub` (user ID) → se não existe na tabela `users`, cria o registro com dados do token (email, nome, avatar). Campos como `city`, `self_level`, `positions` são preenchidos no onboarding após o primeiro login.

### matches
| Coluna                 | Tipo                                          | Notas                           |
| ---------------------- | --------------------------------------------- | ------------------------------- |
| id                     | UUID (PK)                                     |                                 |
| organizer_id           | UUID (FK → users)                             |                                 |
| title                  | VARCHAR (nullable)                            | Opcional, ex: "Vôlei da quinta" |
| modality               | ENUM('V2','V3','V4','V6')                     | Chaves válidas no TS. Display: "2x2","3x3", etc. |
| location_name          | VARCHAR                                       | Ex: "Quadra do SESC"           |
| location_address       | VARCHAR                                       |                                 |
| location_url           | VARCHAR (nullable)                            | Link Google Maps               |
| latitude               | DECIMAL(10,7)                                 | Para busca por raio (PostGIS)  |
| longitude              | DECIMAL(10,7)                                 |                                 |
| scheduled_at           | TIMESTAMPTZ                                   | Data e hora da partida         |
| min_players            | INT                                           | Total (ambos os times). Ex: V6 → min 12 |
| max_players            | INT                                           | Total. Permite reservas. Ex: V6 → max 14 |
| level_filter           | ENUM('BEGINNER','INTERMEDIATE','ADVANCED') (nullable) | Mesmo enum de self_level. Null = aberto a todos |
| cost_per_player        | DECIMAL(10,2) (nullable)                      | Null = gratuita                |
| pix_key                | VARCHAR (nullable)                            | Visível só para CONFIRMED    |
| whatsapp_group_url     | VARCHAR (nullable)                            | Validar formato `https://chat.whatsapp.com/...`. Visível só para CONFIRMED |
| confirmation_deadline  | TIMESTAMPTZ                                   | Prazo pra fechar quórum        |
| cancel_deadline_hours  | INT (default 2)                               | Horas antes sem penalidade     |
| status                 | ENUM('OPEN','CONFIRMED','CLOSED','CANCELLED') |                                 |
| created_at             | TIMESTAMPTZ                                   |                                 |
| updated_at             | TIMESTAMPTZ                                   |                                 |

> **Validação de players**: `min_players` deve ser >= jogadores base da modalidade (V2=4, V3=6, V4=8, V6=12). `max_players` >= `min_players`. Validar no DTO com class-validator.

### match_players
| Coluna          | Tipo                                           | Notas                        |
| --------------- | ---------------------------------------------- | ---------------------------- |
| id              | UUID (PK)                                      |                              |
| match_id        | UUID (FK → matches)                            |                              |
| user_id         | UUID (FK → users)                              |                              |
| status          | ENUM('CONFIRMED','WAITLIST','CANCELLED','REMOVED') |                          |
| payment_status  | ENUM('PENDING','PAID') (default 'PENDING')     | Controlado pelo organizador  |
| position        | INT (nullable)                                 | Posição na waitlist          |
| created_at      | TIMESTAMPTZ                                    | Funciona como "joined_at"    |
| updated_at      | TIMESTAMPTZ                                    | Registra mudanças de status  |

**Constraint**: UNIQUE(match_id, user_id)

### ratings
| Coluna          | Tipo                                           | Notas                        |
| --------------- | ---------------------------------------------- | ---------------------------- |
| id              | UUID (PK)                                      |                              |
| match_id        | UUID (FK → matches)                            |                              |
| rater_id        | UUID (FK → users)                              | Quem avaliou                 |
| rated_id        | UUID (FK → users)                              | Quem foi avaliado            |
| skill_vote      | ENUM('BELOW','BALANCED','ABOVE')               | Relativo ao nível declarado  |
| conduct_vote    | ENUM('UP','DOWN')                              | Polegar cima/baixo           |
| created_at      | TIMESTAMPTZ                                    |                              |
| updated_at      | TIMESTAMPTZ                                    | Herdado. Não usado (rating é imutável) |

**Constraints**: UNIQUE(match_id, rater_id, rated_id) — uma avaliação por par por partida. CHECK(rater_id != rated_id).

### alerts
| Coluna          | Tipo                                           | Notas                             |
| --------------- | ---------------------------------------------- | --------------------------------- |
| id              | UUID (PK)                                      |                                   |
| user_id         | UUID (FK → users)                              |                                   |
| latitude        | DECIMAL(10,7)                                  | Centro do raio de busca           |
| longitude       | DECIMAL(10,7)                                  |                                   |
| radius_km       | INT (default 10)                               |                                   |
| active          | BOOLEAN (default true)                         |                                   |
| created_at      | TIMESTAMPTZ                                    |                                   |
| updated_at      | TIMESTAMPTZ                                    |                                   |

### push_tokens
| Coluna          | Tipo                                           | Notas                        |
| --------------- | ---------------------------------------------- | ---------------------------- |
| id              | UUID (PK)                                      |                              |
| user_id         | UUID (FK → users)                              |                              |
| token           | VARCHAR                                        | Expo push token              |
| device_id       | VARCHAR                                        | Pra gerenciar múltiplos      |
| active          | BOOLEAN (default true)                         |                              |
| created_at      | TIMESTAMPTZ                                    |                              |
| updated_at      | TIMESTAMPTZ                                    |                              |

**Constraint**: UNIQUE(user_id, device_id) — um token por dispositivo por usuário. Upsert ao registrar token.

## Roadmap V1 — Etapas

| #  | Etapa                        | Status | Critério de Pronto                                                              |
| -- | ---------------------------- | ------ | ------------------------------------------------------------------------------- |
| 01 | Setup dos repositórios       | 🔲     | Repos backend (NestJS) e mobile (Expo) criados, TypeORM configurado, Supabase conectado |
| 02 | Auth (Supabase)              | 🔲     | Login Google/Apple funcional, guard de auth protegendo rotas, token validado    |
| 03 | Módulo Users                 | 🔲     | CRUD de perfil, endpoint GET /users/me, atualização de posições e nível         |
| 04 | Módulo Matches (CRUD)        | 🔲     | Criar, listar, detalhar, cancelar partida. Filtro por raio (PostGIS)           |
| 05 | Módulo Match Players         | 🔲     | Entrar/sair de partida, waitlist automática, transição de status                |
| 06 | Gestão do Organizador        | 🔲     | Checklist de pagamento, remover jogador, chamar da waitlist                     |
| 07 | Módulo Ratings               | 🔲     | Avaliação pós-partida com janela de 24h, avaliações cegas, cálculo de score    |
| 08 | Cancelamento e No-show       | 🔲     | Regra de prazo, contador de furos, badge "Costuma cancelar"                    |
| 09 | Módulo Notifications         | 🔲     | Push via Expo: falta jogador, partida confirmada, vaga aberta, alerta regional |
| 10 | Módulo Alerts (Me Avise)     | 🔲     | CRUD de alertas por raio, trigger ao criar partida em área coberta             |
| 11 | Telas Mobile (Expo)          | 🔲     | Home, criar partida, detalhe, minhas partidas, perfil, login                   |
| 12 | Integração e Testes E2E      | 🔲     | Fluxo completo funcional: criar → entrar → jogar → avaliar                    |
| 13 | Polish e Deploy              | 🔲     | App publicável, backend no Render, banco no Supabase, push funcionando         |

## Padrão de Resposta da API

Todas as respostas seguem o mesmo envelope:

```typescript
// Sucesso
{
  "data": { ... },         // objeto ou array
  "meta": {                // só em listagens paginadas
    "page": 1,
    "limit": 20,
    "total": 58
  }
}

// Erro
{
  "statusCode": 404,
  "message": "Partida não encontrada",
  "error": "Not Found"
}
```

- Paginação padrão: `?page=1&limit=20`. Limite máximo: 50.
- Listagens de coleções abertas SEMPRE paginadas. Subcoleções com limite natural pequeno (ex: jogadores de uma partida, avaliações de um jogador numa partida) podem retornar sem paginação.

## Variáveis de Ambiente

O projeto deve ter um `.env.example` na raiz com todas as variáveis obrigatórias:

```env
# Banco
DATABASE_URL=postgresql://user:pass@host:5432/dbname

# Supabase Auth
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_ANON_KEY=eyJ...
SUPABASE_JWT_SECRET=super-secret

# App
NODE_ENV=development
APP_PORT=3000
API_PREFIX=api/v1

# Expo Push
EXPO_ACCESS_TOKEN=
```

Claude Code deve criar o `.env.example` mas NUNCA criar ou modificar o `.env` real.

## Segurança

- Helmet habilitado globalmente no `main.ts`.
- CORS configurado (origins restritas, não usar `*` em produção).
- Rate limiting global com `@nestjs/throttler` (padrão: 60 requests/minuto por IP).
- Validação global com `ValidationPipe` (whitelist: true, forbidNonWhitelisted: true, transform: true).
- Nunca expor stack traces em produção.

## Convenções de Entidades TypeORM

- **Naming Strategy**: Usar `SnakeNamingStrategy` do pacote `typeorm-naming-strategies` na configuração do TypeORM. Isso garante que propriedades camelCase no TS (`createdAt`) mapeiam automaticamente para colunas snake_case no banco (`created_at`).
- **Table name explícito**: Sempre declarar o nome da tabela no decorator: `@Entity('matches')`, `@Entity('users')`, etc. Sem isso, TypeORM usa o nome da classe em lowercase singular (`match`), que conflita com a convenção de tabelas no plural.
- Todas as entidades estendem `AbstractEntity` (em `src/database/entities/abstract.entity.ts`) com `id`, `created_at`, `updated_at`. NÃO usar o `BaseEntity` do TypeORM — o nome `AbstractEntity` evita conflito de import.
- O `AbstractEntity` deve usar `@PrimaryGeneratedColumn('uuid')` para `id`, `@CreateDateColumn()` para `created_at`, e `@UpdateDateColumn()` para `updated_at` — TypeORM gerencia esses timestamps automaticamente.
- IDs são UUID v4 gerados pelo banco (`@PrimaryGeneratedColumn('uuid')`). **Exceção**: `users.id` usa `@PrimaryColumn('uuid')` porque o ID vem do Supabase Auth, não é gerado pelo nosso banco.
- Soft delete: NÃO usar na v1. Delete é hard delete. Se precisar no futuro, adiciona.
- Relations: sempre usar `{ lazy: false }`. Carregar relações explicitamente no service com `relations: [...]` no find.
- Colunas geográficas (latitude/longitude): usar colunas `DECIMAL(10,7)` separadas na v1 (não geometry type do PostGIS). PostGIS é usado apenas nas queries de busca por raio via `ST_DWithin` com cast.
- Timestamps: SEMPRE usar `TIMESTAMPTZ` (timestamp with time zone), nunca `TIMESTAMP` sem timezone.

## Regras para Claude Code

- Sempre leia este arquivo antes de iniciar qualquer tarefa.
- Uma etapa por vez. Não avance para a próxima sem completar o critério de pronto.
- Siga as convenções de nomenclatura definidas acima sem exceção.
- Cada módulo deve ter: entity, dto (create/update/response), service, controller, module, e spec do service.
- Use class-validator nos DTOs para validação.
- Use class-transformer para serialização.
- Trate erros com exceções HTTP do NestJS (NotFoundException, ForbiddenException, etc.).
- Não instale dependências extras sem justificativa documentada.
- Commits granulares: um commit por feature lógica completada.
- **Git**: Ao iniciar uma etapa, criar branch `feat/etapa-XX-descricao` a partir da main e fazer checkout. Não fazer push, merge ou qualquer outra operação git — o dev faz manualmente.
- **Padrão de branch**: `feat/etapa-01-setup`, `feat/etapa-02-auth`, `feat/etapa-03-users`, etc.
- **Banco de dados (CRÍTICO)**: Pode criar arquivos de migrations e seeds, mas NUNCA executá-los (nenhum comando `migration:run`, `seed:run`, etc.). TypeORM SEMPRE com `synchronize: false`. Quem executa migrations e seeds é o dev manualmente.
- **API Requests**: Ao criar novos endpoints, adicionar os requests correspondentes no arquivo `api-requests.http` na raiz do projeto, organizados por etapa. Incluir variantes com e sem token quando o endpoint for protegido.

## Proibições Explícitas (Anti-patterns)

O Claude Code NUNCA deve:
- Usar `synchronize: true` no TypeORM em nenhuma circunstância.
- Executar migrations ou seeds.
- Criar ou modificar arquivos `.env` (apenas `.env.example`).
- Usar `any` como tipo no TypeScript (exceto em casos extremos documentados com `// eslint-disable`).
- Retornar entidades brutas do banco nos endpoints — sempre usar DTOs de response.
- Usar `@Res()` do Express nos controllers — deixar o NestJS gerenciar a resposta.
- Importar módulos circulares — usar `forwardRef` apenas se inevitável e documentar o motivo.
- Fazer push, merge, rebase ou qualquer operação git remota.
- Criar lógica de negócio no controller — toda lógica fica no service.
- Usar `console.log` — usar o Logger do NestJS.
