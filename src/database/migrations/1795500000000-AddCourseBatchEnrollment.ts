
import {
  MigrationInterface,
  QueryRunner,
} from 'typeorm';

export class AddCourseBatchEnrollment1795500000000
  implements MigrationInterface
{
  name = 'AddCourseBatchEnrollment1795500000000';

  public async up(
    queryRunner: QueryRunner,
  ): Promise<void> {

    // =====================================
    // COURSE STATUS ENUM
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "academy_courses_status_enum"
      AS ENUM (
        'ACTIVE',
        'INACTIVE'
      )
    `);

    // =====================================
    // COURSES
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "academy_courses" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),

        "code" varchar(40) NOT NULL,

        "name" varchar(180) NOT NULL,

        "description" text,

        "syllabus" text,

        "duration" varchar(100),

        "prerequisites" text,

        "standardFee" numeric(12,2)
          NOT NULL DEFAULT 0,

        "status" "academy_courses_status_enum"
          NOT NULL DEFAULT 'ACTIVE',

        "createdAt" timestamp
          NOT NULL DEFAULT now(),

        "updatedAt" timestamp
          NOT NULL DEFAULT now(),

        CONSTRAINT "PK_academy_courses_id"
          PRIMARY KEY ("id"),

        CONSTRAINT "UQ_academy_courses_code"
          UNIQUE ("code")
      )
    `);

    // =====================================
    // BATCH STATUS ENUM
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "academy_batches_status_enum"
      AS ENUM (
        'PLANNED',
        'RUNNING',
        'COMPLETED',
        'CANCELLED'
      )
    `);

    // =====================================
    // BATCHES
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "academy_batches" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),

        "course_id" uuid NOT NULL,

        "batchCode" varchar(60) NOT NULL,

        "title" varchar(180),

        "startDate" date,

        "endDate" date,

        "schedule" varchar(180),

        "capacity" integer,

        "instructorId" uuid,

        "status" "academy_batches_status_enum"
          NOT NULL DEFAULT 'PLANNED',

        "createdAt" timestamp
          NOT NULL DEFAULT now(),

        "updatedAt" timestamp
          NOT NULL DEFAULT now(),

        CONSTRAINT "PK_academy_batches_id"
          PRIMARY KEY ("id"),

        CONSTRAINT "UQ_academy_batch_course_code"
          UNIQUE ("course_id", "batchCode"),

        CONSTRAINT "FK_academy_batches_course"
          FOREIGN KEY ("course_id")
          REFERENCES "academy_courses"("id")
          ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_academy_batches_course"
      ON "academy_batches" ("course_id")
    `);

    // =====================================
    // ENROLLMENT STATUS ENUM
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "course_enrollments_status_enum"
      AS ENUM (
        'PENDING',
        'ACTIVE',
        'ON_HOLD',
        'COMPLETED',
        'WITHDRAWN',
        'TRANSFERRED',
        'CANCELLED'
      )
    `);

    // =====================================
    // COURSE ENROLLMENTS
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "course_enrollments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),

        "student_id" uuid NOT NULL,

        "course_id" uuid NOT NULL,

        "batch_id" uuid NOT NULL,

        "status" "course_enrollments_status_enum"
          NOT NULL DEFAULT 'PENDING',

        "feeAtEnrollment" numeric(12,2)
          NOT NULL,

        "enrolledOn" date
          NOT NULL DEFAULT CURRENT_DATE,

        "notes" text,

        "createdById" uuid,

        "createdAt" timestamp
          NOT NULL DEFAULT now(),

        "updatedAt" timestamp
          NOT NULL DEFAULT now(),

        CONSTRAINT "PK_course_enrollments_id"
          PRIMARY KEY ("id"),

        CONSTRAINT "FK_enrollments_student"
          FOREIGN KEY ("student_id")
          REFERENCES "students"("id")
          ON DELETE RESTRICT,

        CONSTRAINT "FK_enrollments_course"
          FOREIGN KEY ("course_id")
          REFERENCES "academy_courses"("id")
          ON DELETE RESTRICT,

        CONSTRAINT "FK_enrollments_batch"
          FOREIGN KEY ("batch_id")
          REFERENCES "academy_batches"("id")
          ON DELETE RESTRICT
      )
    `);

    // =====================================
    // ENROLLMENT INDEXES
    // =====================================

    await queryRunner.query(`
      CREATE INDEX "IDX_enrollment_student_course"
      ON "course_enrollments"
      ("student_id", "course_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_enrollment_batch"
      ON "course_enrollments" ("batch_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_enrollment_status"
      ON "course_enrollments" ("status")
    `);

    // Only one current enrollment in a course
    // per student at a time.
    await queryRunner.query(`
      CREATE UNIQUE INDEX
        "UQ_enrollment_current_student_course"
      ON "course_enrollments"
      ("student_id", "course_id")
      WHERE "status" IN (
        'PENDING',
        'ACTIVE',
        'ON_HOLD'
      )
    `);

    // =====================================
    // ENROLLMENT HISTORY
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "course_enrollment_events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),

        "enrollment_id" uuid NOT NULL,

        "action" varchar(50) NOT NULL,

        "details" jsonb,

        "performedById" uuid,

        "createdAt" timestamptz
          NOT NULL DEFAULT now(),

        CONSTRAINT "PK_course_enrollment_events_id"
          PRIMARY KEY ("id"),

        CONSTRAINT "FK_enrollment_events_enrollment"
          FOREIGN KEY ("enrollment_id")
          REFERENCES "course_enrollments"("id")
          ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_enrollment_events_enrollment"
      ON "course_enrollment_events"
      ("enrollment_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_enrollment_events_created"
      ON "course_enrollment_events"
      ("createdAt")
    `);
  }

  // =====================================
  // ROLLBACK
  // =====================================

  public async down(
    queryRunner: QueryRunner,
  ): Promise<void> {

    // Drop enrollment history first.
    await queryRunner.query(`
      DROP TABLE "course_enrollment_events"
    `);

    // Drop enrollments before batches/courses.
    await queryRunner.query(`
      DROP TABLE "course_enrollments"
    `);

    await queryRunner.query(`
      DROP TYPE "course_enrollments_status_enum"
    `);

    // Drop batches.
    await queryRunner.query(`
      DROP TABLE "academy_batches"
    `);

    await queryRunner.query(`
      DROP TYPE "academy_batches_status_enum"
    `);

    // Drop courses.
    await queryRunner.query(`
      DROP TABLE "academy_courses"
    `);

    await queryRunner.query(`
      DROP TYPE "academy_courses_status_enum"
    `);
  }
}
