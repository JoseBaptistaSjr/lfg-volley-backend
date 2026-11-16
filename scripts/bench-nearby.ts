import { DataSource } from 'typeorm';
import dataSource from '../src/config/typeorm-cli.config';
import { Match } from '../src/database/entities/match.entity';
import { MatchesService } from '../src/modules/matches/matches.service';
import type { ListMatchesQueryDto } from '../src/modules/matches/dto/list-matches-query.dto';

// Mede a busca por raio com a query real gerada pelo MatchesService.
// Só roda em banco descartável (nome terminado em _e2e). Passo a passo em
// docs/performance.md.
const RUNS = 20;
const QUERY = {
  latitude: -23.5614,
  longitude: -46.6559,
  radius_km: 10,
  page: 1,
  limit: 20,
} as ListMatchesQueryDto;

async function main(ds: DataSource): Promise<void> {
  const service = new MatchesService(
    ds.getRepository(Match),
    null as never,
    null as never,
    null as never,
  );
  const qb = service.buildNearbyQuery(QUERY);

  const [sql, params] = qb.getQueryAndParameters();
  const plan = await ds.query<Array<{ 'QUERY PLAN': string }>>(
    `EXPLAIN (ANALYZE, BUFFERS) ${sql}`,
    params,
  );
  console.log(plan.map((row) => row['QUERY PLAN']).join('\n'));

  const timings: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const start = performance.now();
    await qb.getManyAndCount();
    timings.push(performance.now() - start);
  }
  timings.sort((a, b) => a - b);
  console.log(
    `\ngetManyAndCount (${RUNS}x): p50 ${timings[RUNS / 2].toFixed(1)} ms, ` +
      `máx ${timings[RUNS - 1].toFixed(1)} ms`,
  );
}

if (!process.env.DATABASE_URL?.endsWith('_e2e')) {
  throw new Error('Benchmark só roda em banco descartável (*_e2e)');
}

void dataSource.initialize().then((ds) => main(ds).finally(() => ds.destroy()));
