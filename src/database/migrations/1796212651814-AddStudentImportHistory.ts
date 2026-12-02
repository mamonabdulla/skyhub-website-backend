import {
  MigrationInterface,
  QueryRunner,
} from 'typeorm';

export class AddStudentImportHistory1796212651814
  implements MigrationInterface
{
  name = 'AddStudentImportHistory1796212651814';

  public async up(
    queryRunner: QueryRunner,
  ): Promise<void> {
    // ========================================
    // CREATE IMPORT STATUS ENUM
    // ========================================

    await queryRunner.query(`
      CREATE TYPE "public"."student_import_histories_status_enum"
      AS ENUM (
        'PROCESSING',
        'COMPLETED',
        'PARTIAL',
        'FAILED'
      )
    `);

    // ========================================
    // CREATE STUDENT IMPORT HISTORY TABLE
    // ========================================

    await queryRunner.query(`
      CREATE TABLE "student_import_histories" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),

        "importId" character varying(60) NOT NULL,

        "fileName" character varying(255) NOT NULL,

        "fileHash" character varying(64) NOT NULL,

        "totalRows" integer NOT NULL DEFAULT 0,

        "successfulRows" integer NOT NULL DEFAULT 0,

        "duplicateRows" integer NOT NULL DEFAULT 0,

        "failedRows" integer NOT NULL DEFAULT 0,

        "createdStudents" integer NOT NULL DEFAULT 0,

        "createdAdmissions" integer NOT NULL DEFAULT 0,

        "createdEducationRecords" integer NOT NULL DEFAULT 0,

        "createdEnrollments" integer NOT NULL DEFAULT 0,

        "status" "public"."student_import_histories_status_enum"
          NOT NULL DEFAULT 'PROCESSING',

        "errorSummary" jsonb,

        "completedAt" TIMESTAMP WITH TIME ZONE,

        "createdAt" TIMESTAMP WITH TIME ZONE
          NOT NULL DEFAULT now(),

        "updatedAt" TIMESTAMP WITH TIME ZONE
          NOT NULL DEFAULT now(),

        "imported_by_id" uuid,

        CONSTRAINT "PK_28659efdd1c12be5708d61b84be"
          PRIMARY KEY ("id")
      )
    `);

    // ========================================
    // CREATE UNIQUE IMPORT ID INDEX
    // ========================================

    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_fd590701c1766e290192139e6c"
      ON "student_import_histories" ("importId")
    `);

    // ========================================
    // CREATE IMPORT STATUS INDEX
    // ========================================

    await queryRunner.query(`
      CREATE INDEX "IDX_d4f0b4f9c00982b22380648469"
      ON "student_import_histories" ("status")
    `);

    // ========================================
    // LINK IMPORTING ADMIN
    // ========================================

    await queryRunner.query(`
      ALTER TABLE "student_import_histories"

      ADD CONSTRAINT "FK_6a93a7b816246a1765accf427df"

      FOREIGN KEY ("imported_by_id")

      REFERENCES "users"("id")

      ON DELETE SET NULL

      ON UPDATE NO ACTION
    `);
  }

  public async down(
    queryRunner: QueryRunner,
  ): Promise<void> {
    // REMOVE IMPORT HISTORY FOREIGN KEY

    await queryRunner.query(`
      ALTER TABLE "student_import_histories"
      DROP CONSTRAINT "FK_6a93a7b816246a1765accf427df"
    `);

    // REMOVE IMPORT STATUS INDEX

    await queryRunner.query(`
      DROP INDEX "public"."IDX_d4f0b4f9c00982b22380648469"
    `);

    // REMOVE UNIQUE IMPORT ID INDEX

    await queryRunner.query(`
      DROP INDEX "public"."IDX_fd590701c1766e290192139e6c"
    `);

    // REMOVE IMPORT HISTORY TABLE

    await queryRunner.query(`
      DROP TABLE "student_import_histories"
    `);

    // REMOVE IMPORT STATUS ENUM

    await queryRunner.query(`
      DROP TYPE "public"."student_import_histories_status_enum"
    `);
  }
}