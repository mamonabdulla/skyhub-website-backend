
import {
  MigrationInterface,
  QueryRunner,
} from 'typeorm';

// =====================================
// COUNSELOR DIRECTORY MIGRATION
// =====================================

export class AddCounselorDirectory1796000000000
  implements MigrationInterface
{
  name = 'AddCounselorDirectory1796000000000';

  // =====================================
  // CREATE TABLE AND RELATIONSHIP
  // =====================================

  public async up(
    queryRunner: QueryRunner,
  ): Promise<void> {

    // =====================================
    // CREATE COUNSELOR DIRECTORY TABLE
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "counselor_directory" (
        "id" uuid NOT NULL
          DEFAULT uuid_generate_v4(),

        "fullName" varchar(180) NOT NULL,

        "phone" varchar(30),

        "email" varchar(180),

        "isActive" boolean
          NOT NULL DEFAULT true,

        "notes" text,

        "createdAt" timestamp
          NOT NULL DEFAULT now(),

        "updatedAt" timestamp
          NOT NULL DEFAULT now(),

        CONSTRAINT "PK_counselor_directory"
          PRIMARY KEY ("id")
      )
    `);

    // =====================================
    // CREATE COUNSELOR INDEXES
    // =====================================

    await queryRunner.query(`
      CREATE INDEX "IDX_counselor_full_name"
      ON "counselor_directory" ("fullName")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_counselor_active"
      ON "counselor_directory" ("isActive")
    `);

    // =====================================
    // ADD DIRECTORY COUNSELOR COLUMN
    // =====================================

    await queryRunner.query(`
      ALTER TABLE "counseling_records"
      ADD COLUMN "directory_counselor_id" uuid
    `);

    // =====================================
    // CREATE FOREIGN KEY
    // =====================================

    await queryRunner.query(`
      ALTER TABLE "counseling_records"
      ADD CONSTRAINT "FK_counseling_directory_counselor"
      FOREIGN KEY ("directory_counselor_id")
      REFERENCES "counselor_directory"("id")
      ON DELETE SET NULL
    `);

    // =====================================
    // CREATE RELATIONSHIP INDEX
    // =====================================

    await queryRunner.query(`
      CREATE INDEX "IDX_counseling_directory_counselor"
      ON "counseling_records"
      ("directory_counselor_id")
    `);
  }

  // =====================================
  // ROLLBACK
  // =====================================

  public async down(
    queryRunner: QueryRunner,
  ): Promise<void> {

    await queryRunner.query(`
      DROP INDEX "IDX_counseling_directory_counselor"
    `);

    await queryRunner.query(`
      ALTER TABLE "counseling_records"
      DROP CONSTRAINT "FK_counseling_directory_counselor"
    `);

    await queryRunner.query(`
      ALTER TABLE "counseling_records"
      DROP COLUMN "directory_counselor_id"
    `);

    await queryRunner.query(`
      DROP TABLE "counselor_directory"
    `);
  }
}
