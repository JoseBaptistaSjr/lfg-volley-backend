import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRatingsTable1777586513695 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "skill_vote_enum" AS ENUM (
        'BELOW',
        'BALANCED',
        'ABOVE'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "conduct_vote_enum" AS ENUM (
        'UP',
        'DOWN'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "ratings" (
        "id"           UUID                  NOT NULL DEFAULT uuid_generate_v4(),
        "match_id"     UUID                  NOT NULL,
        "rater_id"     UUID                  NOT NULL,
        "rated_id"     UUID                  NOT NULL,
        "skill_vote"   "skill_vote_enum"     NOT NULL,
        "conduct_vote" "conduct_vote_enum"   NOT NULL,
        "created_at"   TIMESTAMPTZ           NOT NULL DEFAULT now(),
        "updated_at"   TIMESTAMPTZ           NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ratings_id"
          PRIMARY KEY ("id"),
        CONSTRAINT "UQ_ratings_match_rater_rated"
          UNIQUE ("match_id", "rater_id", "rated_id"),
        CONSTRAINT "CHK_ratings_no_self_rating"
          CHECK ("rater_id" != "rated_id"),
        CONSTRAINT "FK_ratings_match"
          FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_ratings_rater"
          FOREIGN KEY ("rater_id") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_ratings_rated"
          FOREIGN KEY ("rated_id") REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);
  }

    // Índice em rated_id para queries de stats (WHERE rated_id = $1)
    // O UNIQUE (match_id, rater_id, rated_id) não cobre filtros só por rated_id
    await queryRunner.query(`
      CREATE INDEX "IDX_ratings_rated_id" ON "ratings" ("rated_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_ratings_rated_id"`);
    await queryRunner.query(`DROP TABLE "ratings"`);
    await queryRunner.query(`DROP TYPE "conduct_vote_enum"`);
    await queryRunner.query(`DROP TYPE "skill_vote_enum"`);
  }
}
