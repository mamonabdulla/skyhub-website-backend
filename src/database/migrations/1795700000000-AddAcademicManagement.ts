
import {
  MigrationInterface,
  QueryRunner,
} from 'typeorm';

export class AddAcademicManagement1795700000000
  implements MigrationInterface
{
  name = 'AddAcademicManagement1795700000000';

  // =====================================
  // CREATE ACADEMIC TABLES
  // =====================================

  public async up(
    queryRunner: QueryRunner,
  ): Promise<void> {

    // =====================================
    // ASSESSMENT TYPE ENUM
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "academic_assessments_type_enum"
      AS ENUM (
        'QUIZ',
        'ASSIGNMENT',
        'CLASS_TEST',
        'PRACTICAL',
        'MIDTERM',
        'FINAL',
        'OTHER'
      )
    `);

    // =====================================
    // ASSESSMENT STATUS ENUM
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "academic_assessments_status_enum"
      AS ENUM (
        'DRAFT',
        'PUBLISHED',
        'CLOSED'
      )
    `);

    // =====================================
    // ACADEMIC ASSESSMENTS TABLE
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "academic_assessments" (
        "id" uuid NOT NULL
          DEFAULT uuid_generate_v4(),

        "batch_id" uuid NOT NULL,

        "title" varchar(200) NOT NULL,

        "type" "academic_assessments_type_enum"
          NOT NULL,

        "description" text,

        "assessmentDate" date,

        "maxMarks" decimal(10, 2) NOT NULL,

        "passMarks" decimal(10, 2)
          NOT NULL DEFAULT 0,

        "status" "academic_assessments_status_enum"
          NOT NULL DEFAULT 'DRAFT',

        "createdById" uuid,

        "createdAt" timestamp
          NOT NULL DEFAULT now(),

        "updatedAt" timestamp
          NOT NULL DEFAULT now(),

        CONSTRAINT "PK_academic_assessments_id"
          PRIMARY KEY ("id"),

        CONSTRAINT "FK_academic_assessments_batch"
          FOREIGN KEY ("batch_id")
          REFERENCES "academy_batches"("id")
          ON DELETE RESTRICT
      )
    `);

    // =====================================
    // ASSESSMENT INDEX
    // =====================================

    await queryRunner.query(`
      CREATE INDEX "IDX_academic_assessment_batch"
      ON "academic_assessments" ("batch_id")
    `);

    // =====================================
    // ACADEMIC RESULT STATUS ENUM
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "academic_assessment_results_status_enum"
      AS ENUM (
        'GRADED',
        'ABSENT',
        'EXCUSED'
      )
    `);

    // =====================================
    // ACADEMIC ASSESSMENT RESULTS TABLE
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "academic_assessment_results" (
        "id" uuid NOT NULL
          DEFAULT uuid_generate_v4(),

        "assessment_id" uuid NOT NULL,

        "enrollment_id" uuid NOT NULL,

        "marksObtained" decimal(10, 2),

        "status" "academic_assessment_results_status_enum"
          NOT NULL,

        "feedback" text,

        "gradedById" uuid,

        "gradedAt" timestamp,

        "createdAt" timestamp
          NOT NULL DEFAULT now(),

        "updatedAt" timestamp
          NOT NULL DEFAULT now(),

        CONSTRAINT "PK_academic_assessment_results_id"
          PRIMARY KEY ("id"),

        CONSTRAINT "UQ_academic_result_assessment_enrollment"
          UNIQUE ("assessment_id", "enrollment_id"),

        CONSTRAINT "FK_academic_results_assessment"
          FOREIGN KEY ("assessment_id")
          REFERENCES "academic_assessments"("id")
          ON DELETE RESTRICT,

        CONSTRAINT "FK_academic_results_enrollment"
          FOREIGN KEY ("enrollment_id")
          REFERENCES "course_enrollments"("id")
          ON DELETE RESTRICT
      )
    `);

    // =====================================
    // ACADEMIC RESULT INDEXES
    // =====================================

    await queryRunner.query(`
      CREATE INDEX "IDX_academic_result_assessment"
      ON "academic_assessment_results" ("assessment_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_academic_result_enrollment"
      ON "academic_assessment_results" ("enrollment_id")
    `);
  }

  // =====================================
  // ROLLBACK ACADEMIC TABLES
  // =====================================

  public async down(
    queryRunner: QueryRunner,
  ): Promise<void> {

    // =====================================
    // DROP ACADEMIC RESULTS
    // =====================================

    await queryRunner.query(`
      DROP TABLE "academic_assessment_results"
    `);

    await queryRunner.query(`
      DROP TYPE "academic_assessment_results_status_enum"
    `);

    // =====================================
    // DROP ACADEMIC ASSESSMENTS
    // =====================================

    await queryRunner.query(`
      DROP TABLE "academic_assessments"
    `);

    await queryRunner.query(`
      DROP TYPE "academic_assessments_status_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "academic_assessments_type_enum"
    `);
  }
}
