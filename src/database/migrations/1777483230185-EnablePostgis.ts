import { MigrationInterface, QueryRunner } from 'typeorm';

// Habilita extensão PostGIS necessária para queries geoespaciais (ST_DWithin).
// Deve ser executada ANTES da migration de matches.
export class EnablePostgis1777483230185 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS postgis`);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  public async down(queryRunner: QueryRunner): Promise<void> {
    // Não remover PostGIS no down — pode ser usada por outras tabelas
  }
}
