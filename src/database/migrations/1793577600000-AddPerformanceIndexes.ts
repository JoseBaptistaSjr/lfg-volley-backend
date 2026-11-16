import { MigrationInterface, QueryRunner } from 'typeorm';

// Índices medidos em docs/performance.md (200 mil partidas).
// idx_matches_location: índice de expressão GiST para o ST_DWithin da busca por
// raio. A expressão precisa ser idêntica à de MatchesService.buildNearbyQuery.
// Mantém as colunas DECIMAL do schema, sem coluna geography dedicada.
// CREATE INDEX comum (não CONCURRENTLY): a tabela é pequena e o TypeORM roda
// as migrations em transação. Com volume alto, criar CONCURRENTLY à parte.
export class AddPerformanceIndexes1793577600000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE INDEX idx_matches_location ON matches
      USING GIST ((ST_MakePoint(longitude, latitude)::geography))
    `);
    // GET /matches/participating
    await queryRunner.query(`
      CREATE INDEX idx_match_players_user_status
      ON match_players (user_id, status)
    `);
    // GET /matches/organized
    await queryRunner.query(`
      CREATE INDEX idx_matches_organizer_scheduled
      ON matches (organizer_id, scheduled_at DESC)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX idx_matches_organizer_scheduled`);
    await queryRunner.query(`DROP INDEX idx_match_players_user_status`);
    await queryRunner.query(`DROP INDEX idx_matches_location`);
  }
}
