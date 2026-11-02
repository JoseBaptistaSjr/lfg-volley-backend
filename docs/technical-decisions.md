# Decisões Técnicas — LFG Volley

Registro de todas as decisões arquiteturais e de produto tomadas durante o planejamento.
Formato: decisão, alternativas consideradas, justificativa e data.

---

## DT-001 — Supabase Auth como provider de autenticação

**Decisão**: Usar Supabase Auth com login social (Google/Apple).

> **Atualização:** a v1 foi implementada com e-mail + código de verificação (OTP) no cadastro e login por e-mail e senha (etapa 02.5 do mobile). O Supabase Auth continua sendo o provider; login social segue como evolução possível.

**Alternativas consideradas**:
- Firebase Auth: Mais maduro e com maior adoção, mas adiciona dependência do ecossistema Google sem aproveitar outros serviços Firebase.
- Auth próprio (JWT manual): Controle total, mas alto custo de implementação (refresh tokens, rate limiting, password reset, OAuth flows). Não faz sentido pra v1.

**Justificativa**: Supabase Auth se integra nativamente com o PostgreSQL do Supabase, que já é nosso banco. Um único provider pra banco + auth reduz complexidade operacional. O SDK do Supabase pro React Native funciona bem com Expo. Login social elimina fricção de cadastro — jogador não quer criar senha pra achar uma pelada.

**Data**: 2025-04-17

---

## DT-002 — PostgreSQL + PostGIS para busca geoespacial

**Decisão**: Usar PostgreSQL com extensão PostGIS para queries de proximidade.

**Alternativas consideradas**:
- Cálculo de distância no backend (fórmula de Haversine em código): Simples mas não escala. Sem índice espacial, cada query percorre todas as partidas.
- Serviço externo (Algolia, ElasticSearch): Overengineering pra v1.
- MongoDB com índice geoespacial: Troca de paradigma de banco sem necessidade.

**Justificativa**: PostGIS é a solução padrão da indústria pra queries espaciais em PostgreSQL. "Encontre partidas num raio de 15km" vira uma query indexada eficiente. O Supabase já suporta PostGIS nativamente — basta habilitar a extensão. Sem custo adicional e sem dependência extra.

**Data**: 2025-04-17

---

## DT-003 — Expo Notifications para push

**Decisão**: Usar o serviço de push do Expo (expo-notifications).

**Alternativas consideradas**:
- Firebase Cloud Messaging (FCM) direto: Mais controle, mas requer setup separado pra iOS (APNs) e Android (FCM), além de certificados manuais.
- OneSignal: Bom serviço mas adiciona SDK de terceiro e tem limites no plano gratuito.

**Justificativa**: Como o mobile é Expo, o expo-notifications abstrai FCM e APNs automaticamente. Zero configuração de certificados no MVP. O push token é gerado pelo SDK e armazenado no backend. O serviço de push do Expo é gratuito e sem limite de mensagens. Push é core da v1 (sem ele o app morre), então usar a solução nativa do Expo é o caminho de menor risco.

**Data**: 2025-04-17

---

## DT-004 — Pix manual com checklist (sem gateway de pagamento)

**Decisão**: Na v1, o organizador insere sua chave Pix ao criar a partida. A chave é exibida aos jogadores confirmados. O organizador marca manualmente quem pagou via checklist no app.

**Alternativas consideradas**:
- Gateway de pagamento (Mercado Pago, Stripe): Resolve o problema de verificação automática, mas adiciona complexidade significativa (integração, split, taxas, compliance, conta empresarial).
- Sem pagamento no app: Gera atrito — jogadores precisam combinar fora do app.

**Justificativa**: O público-alvo (vôlei amador) já usa Pix pra tudo. Adicionar um gateway na v1 atrasaria o lançamento em semanas e exigiria CNPJ/conta empresarial. O checklist manual é "bom o suficiente" e espelha o que já acontecem nos grupos de WhatsApp. Gateway com split automático fica pra v3 como feature de monetização.

**Data**: 2025-04-17

---

## DT-005 — Avaliação de Skill relativa ao nível declarado

**Decisão**: Cada jogador faz uma autoavaliação inicial (Iniciante/Intermediário/Avançado). As avaliações pós-partida (Abaixo/Equilibrado/Acima) são relativas a esse nível declarado. Com o tempo, o nível real é calibrado pelas avaliações recebidas.

**Alternativas consideradas**:
- ELO numérico puro: Preciso, mas complexo de implementar corretamente e difícil de explicar pro usuário casual.
- Avaliação absoluta (nota de 1-5): Subjetiva demais. "4 estrelas" não significa nada sem contexto.
- Sem sistema de nível: Partidas desbalanceadas geram frustração e churn.

**Justificativa**: A autoavaliação dá uma âncora inicial ("eu me considero intermediário"). As avaliações dos outros dizem "relativo ao que você declarou, você joga acima/abaixo/no nível". Isso permite calibração orgânica sem fórmula matemática complexa. Se um jogador declarado Intermediário consistentemente recebe "Acima", o sistema pode sugerir reclassificação. Simples de entender, simples de implementar, e evita os problemas de um ELO mal implementado.

**Lógica de calibração (v1 simplificada)**: Contagem simples. Se nas últimas 10 avaliações, 70%+ dizem "Acima", sugerir ao jogador que suba de nível. Se 70%+ dizem "Abaixo", alertar que pode estar no nível errado. Sem forçar mudança automática na v1 — só sugestão.

**Data**: 2025-04-17

---

## DT-006 — Cancelamento com penalidade social (não punitiva)

**Decisão**: Cancelamento livre até X horas antes da partida (configurável pelo organizador, padrão 2h). Após o prazo, conta como furo. Furos acumulados geram badge visível ("Costuma cancelar"). Sem bloqueio ou banimento na v1.

**Alternativas consideradas**:
- Penalidade progressiva com bloqueio: 2 furos = 24h sem entrar em partida, etc. Punição forte pode afastar usuários no início quando a base é pequena.
- Depósito/multa financeira: Complexo de implementar e hostil pra app gratuito.
- Sem penalidade: Incentiva irresponsabilidade e prejudica organizadores.

**Justificativa**: Pressão social funciona melhor que punição em comunidades pequenas/médias. O badge "Costuma cancelar" é informação — o organizador decide se aceita ou não. Isso preserva a liberdade do jogador mas dá transparência. Na v2, se no-shows forem um problema, podemos adicionar restrições mais duras com dados reais de comportamento.

**Data**: 2025-04-17

---

## DT-007 — Monorepo ou repositórios separados

**Decisão**: Repositórios separados — um pro backend (NestJS) e um pro mobile (Expo).

**Alternativas consideradas**:
- Monorepo com Turborepo/Nx: Compartilhamento de tipos e builds unificados, mas adiciona complexidade de tooling que não se justifica com um dev solo ou time pequeno.

**Justificativa**: Repos separados são mais simples de gerenciar, deploy é independente (backend no Render, mobile via EAS Build), e cada repo tem seu próprio CI/CD sem interferência. Tipos compartilhados podem ser sincronizados manualmente ou via pacote npm privado se necessário no futuro. Pra um time pequeno na v1, a simplicidade vence.

**Data**: 2025-04-17

---

## DT-008 — Zustand para estado global no mobile

**Decisão**: Usar Zustand como gerenciador de estado global no React Native.

**Alternativas consideradas**:
- Redux Toolkit: Robusto mas verboso demais pra um app desse porte.
- Context API puro: Funciona pra estado simples, mas causa re-renders desnecessários quando o estado cresce.
- Jotai/Recoil: Bons, mas Zustand tem API mais direta e melhor DX pra projetos menores.

**Justificativa**: Zustand é leve (~1KB), tem zero boilerplate, funciona perfeitamente com React Native, e a API é intuitiva. Pro escopo da v1 (auth state, cache de partidas, perfil do usuário), é mais que suficiente. Migrar pra algo mais robusto no futuro seria trivial se necessário.

**Data**: 2025-04-17

---

## DT-009 — Stories de partidas removidos da v1

**Decisão**: Não implementar stories na v1. Substituir por lista simples de "partidas precisando de jogadores" com badge de urgência.

**Alternativas consideradas**:
- Implementar stories completos: UI de stories horizontais com expiração, como Instagram/WhatsApp.

**Justificativa**: Stories é um componente de UI complexo (scroll horizontal, expiração temporal, animações, visualizações). O objetivo real é comunicar urgência ("falta 1 jogador!"). Uma lista com badges resolve isso com 10% do esforço. Se o app ganhar tração e a feature social fizer sentido, stories entram na v2 junto com o feed.

**Data**: 2025-04-17

---

## DT-010 — Chat removido da v1

**Decisão**: Não implementar chat nativo na v1. O organizador pode incluir link de grupo WhatsApp na partida.

**Alternativas consideradas**:
- Chat via Socket.io/WebSocket: Funcionalidade completa mas custo de implementação e manutenção alto (real-time, persistência, moderação).
- Integração com SendBird/Stream: SDKs prontos mas pagos e adicionam dependência pesada.

**Justificativa**: Chat real-time é caro de fazer, caro de hospedar (connections persistentes), e o público-alvo já usa WhatsApp pra coordenar tudo. Um campo "whatsapp_group_url" na partida resolve 90% do problema com zero complexidade. Chat nativo é feature de v2, quando a retenção justificar o investimento.

**Data**: 2025-04-17

---

## DT-011 — Idioma do código: inglês com comentários em PT-BR

**Decisão**: Todo código (variáveis, funções, classes, tabelas, endpoints) em inglês. Comentários, documentação e commits em português.

**Justificativa**: Inglês no código é padrão da indústria, facilita contribuições futuras e evita mistura de idiomas em nomes compostos. Comentários em PT-BR porque o time é brasileiro e o contexto do domínio (vôlei amador, Pix, etc.) é mais natural em português. Commits em português seguem Conventional Commits adaptado.

**Data**: 2025-04-17

---

## DT-012 — Workflow de desenvolvimento com Claude

**Decisão**: Três camadas de uso do Claude, cada uma com papel definido.

| Camada       | Modelo | Uso                                                  |
| ------------ | ------ | ---------------------------------------------------- |
| Estratégica  | Opus   | Decisões de arquitetura, schema, problemas complexos  |
| Tática       | Sonnet | Geração e refinamento de prompts pro Claude Code      |
| Execução     | Code   | Implementação de código, uma etapa por vez            |

**Arquivos de contexto**:
- `claude.md`: Fonte de verdade operacional. Lido por todas as camadas.
- `docs/technical-decisions.md`: Registro de justificativas. Consultado quando surgir dúvida.

**Fluxo de geração de prompts (Sonnet)**:
1. **Gerar**: Sonnet cria o rascunho da prompt seguindo o formato abaixo.
2. **Refinar**: Sonnet revisa a própria prompt buscando ambiguidades, informações faltantes, contradições com o claude.md, e pontos onde o Claude Code poderia interpretar errado. Entrega a versão final corrigida.

O Sonnet deve fazer as duas etapas em sequência na mesma resposta — rascunho interno, revisão crítica, e output da versão final já refinada.

**Formato de prompt pro Claude Code** (gerado pelo Sonnet):
```
## Contexto
[O que já existe, estado atual do projeto]

## Objetivo
[O que deve ser implementado nesta etapa]

## Restrições
[Convenções, limitações, dependências, referências ao claude.md]

## Output esperado
[Arquivos, testes, endpoints que devem existir ao final]

## Critério de Pronto
[Condições objetivas para considerar a etapa concluída]
```

**Justificativa**: Opus é caro em tokens — reservar pra decisões de alto impacto. Sonnet é eficiente pra gerar prompts padronizados. A etapa de refinamento substitui o fluxo anterior de usar Gemini + Claude para gerar e refinar. Sonnet consegue fazer ambos com qualidade desde que seja instruído explicitamente a revisar. Claude Code executa melhor com instruções estruturadas e contexto claro (claude.md). Uma etapa por vez evita outputs incompletos e facilita review.

**Data**: 2025-04-17

---

## DT-013 — Validação de JWT via Supabase SDK (não local)

**Decisão**: Usar `supabase.auth.getUser(token)` do SDK oficial ao invés de verificação local com `jsonwebtoken` + `SUPABASE_JWT_SECRET`.

**Alternativas consideradas**:
- Verificação local com `jsonwebtoken` + HS256 secret: Sem chamada de rede, mais rápido (~1ms). Mas depende do JWT Secret legado que o Supabase está descontinuando em favor de JWT Signing Keys assimétricas.
- Verificação local com JWKS (chaves públicas): Possível com `jose` ou `jwks-rsa`, mas adiciona complexidade de cache de chaves e rotação.

**Justificativa**: O Supabase migrou pra JWT Signing Keys assimétricas. O secret legado ainda funciona mas está em processo de descontinuação. Usar `supabase.auth.getUser()` é a abordagem recomendada pela documentação oficial, funciona automaticamente com qualquer esquema de signing, e simplifica o guard (sem dependência extra). A latência adicional (~100ms por request) é aceitável pro MVP. Se virar gargalo no futuro, cache de sessão com TTL curto resolve.

**Data**: 2025-04-19

---

## DT-014 — Ciclo de vida automático das partidas com @nestjs/schedule

**Decisão**: Job agendado (`MatchLifecycleService`, a cada 5 minutos) faz as transições de status baseadas no tempo:
- `OPEN` com `confirmation_deadline` vencido → `CANCELLED` (quórum não atingido), com push para jogadores e organizador.
- `CONFIRMED` com `scheduled_at` no passado → `CLOSED`.

**Alternativas consideradas**: pg_cron no Supabase (lógica de negócio fora do código e sem testes), status calculado na leitura (espalha a regra por todas as queries).

**Justificativa**: Sem a transição, `CLOSED` nunca era alcançado — partidas passadas ficavam visíveis na Home e partidas sem quórum ficavam `OPEN` para sempre. `@nestjs/schedule` é o pacote oficial do NestJS, mantém a regra testável junto ao domínio. Cada partida expirada é tratada em transação com o mesmo lock pessimista de join/leave, com re-checagem de status sob lock.

**Limitação conhecida**: no plano free do Render a instância hiberna e o job não roda enquanto ela dorme. As leituras críticas não dependem do job: a listagem pública filtra `scheduled_at > NOW()` e join/leave rejeitam partidas passadas.

**Data**: 2026-10-26

---

## DT-015 — Modo demo para rodar localmente sem contas externas

**Decisão**: `AUTH_MODE=demo` troca o `SupabaseAuthGuard` pelo `DemoAuthGuard`, que aceita apenas os jogadores fictícios do seed (o id do jogador é o token). O `docker compose up` sobe banco e API nesse modo, aplica as migrations e recria o seed.

**Alternativas consideradas**: Supabase local via CLI (é o Auth real, mas exige instalar a CLI e sobe cerca de 10 containers), apenas deploy público (depende de contas e de planos gratuitos que hibernam).

**Justificativa**: Quem avalia ou contribui com o projeto precisa conseguir rodá-lo com um comando, sem criar contas. O fluxo de negócio é idêntico; só a origem da identidade muda.

**Salvaguardas**: Um bypass de autenticação em produção seria grave, então `isDemoAuth()` lança erro com `NODE_ENV=production` e a API não sobe. O modo é opt-in (padrão é Supabase), as rotas `/demo` só existem nele, e a trava tem teste. O `SupabaseAuthGuard` segue coberto por testes unitários.

**Data**: 2026-11-02

---

## DT-016 — Índice GiST de expressão para a busca por raio

**Decisão**: Criar `idx_matches_location` sobre `ST_MakePoint(longitude, latitude)::geography`, mantendo as colunas `DECIMAL`.

**Alternativas consideradas**: Coluna `geography` gerada (mais explícita, mas muda o schema e a regra de manter colunas `DECIMAL` na v1), cache de resultados (mascara o problema e complica a invalidação).

**Justificativa**: Com 200 mil partidas, a busca caiu de 212 ms para 22 ms sem alterar schema nem query. O risco de um índice de expressão é deixar de ser usado se a query mudar, então um teste E2E verifica o plano de execução. Medições em `docs/performance.md`.

**Data**: 2026-11-02

---

## DT-017 — Observabilidade com Pino e Sentry

**Decisão**: Logs JSON com `nestjs-pino`, um id por requisição (header `x-request-id`) e rastreio de erros inesperados com `@sentry/nestjs`, ativado por `SENTRY_DSN`.

**Alternativas consideradas**: Logger padrão do NestJS (texto sem correlação entre linhas), stack própria de métricas com Prometheus e Grafana (operação pesada demais para o tamanho do projeto).

**Justificativa**: São o mínimo para investigar um problema em produção. O logger do NestJS segue em uso no código, redirecionado ao Pino, então nenhum service mudou. Enviar só erros (sem tracing) mantém o plano gratuito.

**Privacidade**: Logs não guardam query string, que contém a localização do usuário, nem headers de autenticação, e identificam usuários pelo id, não pelo e-mail. Corpos de requisição não são registrados.

**Data**: 2026-11-02
