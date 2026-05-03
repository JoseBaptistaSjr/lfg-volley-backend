import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePushTokensTable1777847959541 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "push_tokens" (
        "id"         UUID          NOT NULL DEFAULT uuid_generate_v4(),
        "user_id"    UUID          NOT NULL,
        "token"      VARCHAR       NOT NULL,
        "device_id"  VARCHAR       NOT NULL,
        "active"     BOOLEAN       NOT NULL DEFAULT true,
        "created_at" TIMESTAMPTZ   NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ   NOT NULL DEFAULT now(),
        CONSTRAINT "PK_push_tokens_id"
          PRIMARY KEY ("id"),
        CONSTRAINT "UQ_push_tokens_user_device"
          UNIQUE ("user_id", "device_id"),
        CONSTRAINT "FK_push_tokens_user"
          FOREIGN KEY ("user_id") REFERENCES "users"("id")
          ON DELETE CASCADE
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "push_tokens"`);
  }
}
