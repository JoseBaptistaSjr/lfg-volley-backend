import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMatchPlayersTable1777505042380 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "match_player_status_enum" AS ENUM (
        'CONFIRMED',
        'WAITLIST',
        'CANCELLED',
        'REMOVED'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "payment_status_enum" AS ENUM (
        'PENDING',
        'PAID'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "match_players" (
        "id"             UUID                        NOT NULL DEFAULT uuid_generate_v4(),
        "match_id"       UUID                        NOT NULL,
        "user_id"        UUID                        NOT NULL,
        "status"         "match_player_status_enum"  NOT NULL,
        "payment_status" "payment_status_enum"       NOT NULL DEFAULT 'PENDING',
        "position"       INT,
        "created_at"     TIMESTAMPTZ                 NOT NULL DEFAULT now(),
        "updated_at"     TIMESTAMPTZ                 NOT NULL DEFAULT now(),
        CONSTRAINT "PK_match_players_id"
          PRIMARY KEY ("id"),
        CONSTRAINT "UQ_match_players_match_user"
          UNIQUE ("match_id", "user_id"),
        CONSTRAINT "FK_match_players_match"
          FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_match_players_user"
          FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);

    // Índice composto para consultas frequentes de jogadores por partida e status
    await queryRunner.query(`
      CREATE INDEX "IDX_match_players_match_status"
        ON "match_players" ("match_id", "status")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_match_players_match_status"`);
    await queryRunner.query(`DROP TABLE "match_players"`);
    await queryRunner.query(`DROP TYPE "payment_status_enum"`);
    await queryRunner.query(`DROP TYPE "match_player_status_enum"`);
  }
}
