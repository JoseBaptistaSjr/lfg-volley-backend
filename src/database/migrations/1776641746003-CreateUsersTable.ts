import { MigrationInterface, QueryRunner } from 'typeorm';

// EXCEÇÃO DOCUMENTADA: esta migration é executada pelo Claude Code (Etapa 02).
// Motivo: sem a tabela users não é possível testar o fluxo de autenticação.
// Nas demais etapas, migrations são criadas mas executadas manualmente pelo dev.
export class CreateUsersTable1776641746003 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Habilitar uuid-ossp para geração de UUIDs pelo banco nas demais tabelas
    await queryRunner.query(
      `CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`,
    );

    await queryRunner.query(`
      CREATE TYPE "player_level_enum" AS ENUM (
        'BEGINNER',
        'INTERMEDIATE',
        'ADVANCED'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "users" (
        "id"            UUID          NOT NULL,
        "email"         VARCHAR       NOT NULL,
        "name"          VARCHAR       NOT NULL,
        "avatar_url"    VARCHAR,
        "city"          VARCHAR,
        "self_level"    "player_level_enum",
        "positions"     VARCHAR[],
        "no_show_count" INT           NOT NULL DEFAULT 0,
        "created_at"    TIMESTAMPTZ   NOT NULL DEFAULT now(),
        "updated_at"    TIMESTAMPTZ   NOT NULL DEFAULT now(),
        CONSTRAINT "PK_users_id"    PRIMARY KEY ("id"),
        CONSTRAINT "UQ_users_email" UNIQUE ("email")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "player_level_enum"`);
  }
}
