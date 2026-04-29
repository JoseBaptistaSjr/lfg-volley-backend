import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMatchesTable1777483230186 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "match_status_enum" AS ENUM (
        'OPEN',
        'CONFIRMED',
        'CLOSED',
        'CANCELLED'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "modality_enum" AS ENUM (
        'V2',
        'V3',
        'V4',
        'V6'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "matches" (
        "id"                    UUID          NOT NULL DEFAULT uuid_generate_v4(),
        "organizer_id"          UUID          NOT NULL,
        "title"                 VARCHAR,
        "modality"              "modality_enum"       NOT NULL,
        "location_name"         VARCHAR               NOT NULL,
        "location_address"      VARCHAR               NOT NULL,
        "location_url"          VARCHAR,
        "latitude"              DECIMAL(10,7)         NOT NULL,
        "longitude"             DECIMAL(10,7)         NOT NULL,
        "scheduled_at"          TIMESTAMPTZ           NOT NULL,
        "min_players"           INT                   NOT NULL,
        "max_players"           INT                   NOT NULL,
        "level_filter"          "player_level_enum",
        "cost_per_player"       DECIMAL(10,2),
        "pix_key"               VARCHAR,
        "whatsapp_group_url"    VARCHAR,
        "confirmation_deadline" TIMESTAMPTZ           NOT NULL,
        "cancel_deadline_hours" INT                   NOT NULL DEFAULT 2,
        "status"                "match_status_enum"   NOT NULL DEFAULT 'OPEN',
        "created_at"            TIMESTAMPTZ           NOT NULL DEFAULT now(),
        "updated_at"            TIMESTAMPTZ           NOT NULL DEFAULT now(),
        CONSTRAINT "PK_matches_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_matches_organizer"
          FOREIGN KEY ("organizer_id") REFERENCES "users"("id")
          ON DELETE RESTRICT
      )
    `);

    // Índice em scheduled_at para ordenação eficiente nas listagens
    await queryRunner.query(`
      CREATE INDEX "IDX_matches_scheduled_at" ON "matches" ("scheduled_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_matches_scheduled_at"`);
    await queryRunner.query(`DROP TABLE "matches"`);
    await queryRunner.query(`DROP TYPE "modality_enum"`);
    await queryRunner.query(`DROP TYPE "match_status_enum"`);
  }
}
