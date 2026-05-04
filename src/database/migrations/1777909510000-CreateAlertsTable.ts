import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAlertsTable1777909510000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "alerts" (
        "id"         UUID          NOT NULL DEFAULT uuid_generate_v4(),
        "user_id"    UUID          NOT NULL,
        "latitude"   DECIMAL(10,7) NOT NULL,
        "longitude"  DECIMAL(10,7) NOT NULL,
        "radius_km"  INT           NOT NULL DEFAULT 10,
        "active"     BOOLEAN       NOT NULL DEFAULT true,
        "created_at" TIMESTAMPTZ   NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ   NOT NULL DEFAULT now(),
        CONSTRAINT "PK_alerts_id"
          PRIMARY KEY ("id"),
        CONSTRAINT "FK_alerts_user"
          FOREIGN KEY ("user_id") REFERENCES "users"("id")
          ON DELETE CASCADE
      )
    `);

    // Índice composto para listagem de alertas por usuário e status
    await queryRunner.query(`
      CREATE INDEX "IDX_alerts_user_active"
        ON "alerts" ("user_id", "active")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_alerts_user_active"`);
    await queryRunner.query(`DROP TABLE "alerts"`);
  }
}
