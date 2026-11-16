# Performance da busca por raio

Medições feitas com o PostGIS do `docker-compose.e2e.yml` numa máquina local, com **200 mil partidas** concentradas em 10 capitais e 400 mil inscrições. O resultado da busca (raio de 10 km em São Paulo, partidas futuras) tem 111 partidas. Valem como comparação entre antes e depois, não como previsão de latência em produção.

## O problema

A busca calculava a distância em `ST_DWithin` sem índice espacial. O banco usava o índice de `scheduled_at` e testava a distância de cada uma das ~60 mil partidas futuras do país inteiro:

```
Parallel Bitmap Heap Scan on matches
  Rows Removed by Filter: 19984   (por worker)
  ->  Bitmap Index Scan on "IDX_matches_scheduled_at"
```

## A solução

Um índice GiST de expressão sobre o mesmo cálculo da query, sem mudar o schema:

```sql
CREATE INDEX idx_matches_location ON matches
USING GIST ((ST_MakePoint(longitude, latitude)::geography));
```

Agora o banco cruza os dois índices e só avalia a distância de 290 linhas candidatas:

```
Bitmap Heap Scan on matches
  Rows Removed by Filter: 179
  ->  BitmapAnd
        ->  Bitmap Index Scan on idx_matches_location
        ->  Bitmap Index Scan on "IDX_matches_scheduled_at"
```

## Resultados

| Consulta | Antes | Depois |
|---|---|---|
| Busca por raio via TypeORM, com contagem (p50 de 20 execuções) | 212 ms | 22 ms |
| Busca por raio, `EXPLAIN ANALYZE` | 119 ms | 15 ms |
| Partidas em que o usuário está inscrito | 24 ms | 0,8 ms |
| Partidas organizadas pelo usuário | 45 ms | 0,2 ms |

**Custo:** 14 MB de índice espacial para 33 MB de tabela, além de escrita um pouco mais lenta ao criar partidas. É aceitável numa tabela com muito mais leitura do que escrita.

## Proteção contra regressão

Um índice de expressão deixa de ser usado, sem nenhum erro, se a query mudar. O teste `test/nearby-index.e2e-spec.ts` faz `EXPLAIN` da query real gerada pelo service e falha se `idx_matches_location` sair do plano.

## Como reproduzir

Apenas em banco descartável (o script recusa outros):

```bash
npm run test:e2e:db
export DATABASE_URL=postgresql://postgres:postgres@localhost:5440/lfg_volley_e2e
npm run typeorm:run
docker exec -i lfg_volley_postgres_e2e psql -q -U postgres -d lfg_volley_e2e < scripts/bench-nearby-seed.sql
npx ts-node --transpile-only scripts/bench-nearby.ts

# Para ver o "antes", remova o índice e rode de novo:
docker exec lfg_volley_postgres_e2e psql -U postgres -d lfg_volley_e2e -c "DROP INDEX idx_matches_location; ANALYZE matches;"
```
