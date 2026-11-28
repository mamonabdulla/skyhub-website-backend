import {
  MigrationInterface,
  QueryRunner,
} from 'typeorm';

export class AddCourseFinalResults1796300000000
  implements MigrationInterface
{
  name = 'AddCourseFinalResults1796300000000';

  public async up(
    queryRunner: QueryRunner,
  ): Promise<void> {
    // =====================================
    // FINAL RESULT STATUS ENUM
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "course_final_results_status_enum"
      AS ENUM ('PASSED', 'FAILED')
    `);

    // =====================================
    // COURSE FINAL RESULTS TABLE
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "course_final_results" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),

        "enrollment_id" uuid NOT NULL,

        "assessment_result_id" uuid NOT NULL,

        "attemptNumber" integer NOT NULL DEFAULT 1,

        "maxMarks" numeric(10,2) NOT NULL,

        "passMarks" numeric(10,2) NOT NULL,

        "marksObtained" numeric(10,2) NOT NULL,

        "status" "course_final_results_status_enum" NOT NULL,

        "examDate" date NULL,

        "feedback" text NULL,

        "finalizedById" uuid NULL,

        "finalizedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),

        CONSTRAINT "PK_course_final_results"
          PRIMARY KEY ("id"),

        CONSTRAINT "UQ_course_final_result_enrollment_attempt"
          UNIQUE ("enrollment_id", "attemptNumber"),

        CONSTRAINT "UQ_course_final_result_assessment_result"
          UNIQUE ("assessment_result_id"),

        CONSTRAINT "FK_course_final_result_enrollment"
          FOREIGN KEY ("enrollment_id")
          REFERENCES "course_enrollments"("id")
          ON DELETE RESTRICT,

        CONSTRAINT "FK_course_final_result_assessment_result"
          FOREIGN KEY ("assessment_result_id")
          REFERENCES "academic_assessment_results"("id")
          ON DELETE RESTRICT
      )
    `);

    // =====================================
    // INDEX
    // =====================================

    await queryRunner.query(`
      CREATE INDEX "IDX_course_final_result_enrollment"
      ON "course_final_results" ("enrollment_id")
    `);
  }

  public async down(
    queryRunner: QueryRunner,
  ): Promise<void> {
    await queryRunner.query(`
      DROP TABLE "course_final_results"
    `);

    await queryRunner.query(`
      DROP TYPE "course_final_results_status_enum"
    `);
  }
}