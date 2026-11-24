
import {
  MigrationInterface,
  QueryRunner,
} from 'typeorm';

export class AddAttendanceManagement1795600000000
  implements MigrationInterface
{
  name = 'AddAttendanceManagement1795600000000';

  // =====================================
  // CREATE ATTENDANCE TABLES
  // =====================================

  public async up(
    queryRunner: QueryRunner,
  ): Promise<void> {

    // =====================================
    // ATTENDANCE SESSION STATUS ENUM
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "attendance_sessions_status_enum"
      AS ENUM (
        'SCHEDULED',
        'COMPLETED',
        'CANCELLED'
      )
    `);

    // =====================================
    // ATTENDANCE SESSIONS TABLE
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "attendance_sessions" (
        "id" uuid NOT NULL
          DEFAULT uuid_generate_v4(),

        "batch_id" uuid NOT NULL,

        "sessionDate" date NOT NULL,

        "startTime" varchar(20),

        "endTime" varchar(20),

        "topic" varchar(200) NOT NULL,

        "description" text,

        "status" "attendance_sessions_status_enum"
          NOT NULL DEFAULT 'SCHEDULED',

        "createdById" uuid,

        "createdAt" timestamp
          NOT NULL DEFAULT now(),

        "updatedAt" timestamp
          NOT NULL DEFAULT now(),

        CONSTRAINT "PK_attendance_sessions_id"
          PRIMARY KEY ("id"),

        CONSTRAINT "FK_attendance_sessions_batch"
          FOREIGN KEY ("batch_id")
          REFERENCES "academy_batches"("id")
          ON DELETE RESTRICT
      )
    `);

    // =====================================
    // SESSION INDEXES
    // =====================================

    await queryRunner.query(`
      CREATE INDEX "IDX_attendance_session_batch"
      ON "attendance_sessions" ("batch_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_attendance_session_date"
      ON "attendance_sessions" ("sessionDate")
    `);

    // =====================================
    // ATTENDANCE RECORD STATUS ENUM
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "attendance_records_status_enum"
      AS ENUM (
        'PRESENT',
        'ABSENT',
        'LATE',
        'EXCUSED'
      )
    `);

    // =====================================
    // ATTENDANCE RECORDS TABLE
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "attendance_records" (
        "id" uuid NOT NULL
          DEFAULT uuid_generate_v4(),

        "session_id" uuid NOT NULL,

        "enrollment_id" uuid NOT NULL,

        "status" "attendance_records_status_enum"
          NOT NULL,

        "remarks" text,

        "markedById" uuid,

        "createdAt" timestamp
          NOT NULL DEFAULT now(),

        "updatedAt" timestamp
          NOT NULL DEFAULT now(),

        CONSTRAINT "PK_attendance_records_id"
          PRIMARY KEY ("id"),

        CONSTRAINT "UQ_attendance_session_enrollment"
          UNIQUE ("session_id", "enrollment_id"),

        CONSTRAINT "FK_attendance_records_session"
          FOREIGN KEY ("session_id")
          REFERENCES "attendance_sessions"("id")
          ON DELETE CASCADE,

        CONSTRAINT "FK_attendance_records_enrollment"
          FOREIGN KEY ("enrollment_id")
          REFERENCES "course_enrollments"("id")
          ON DELETE RESTRICT
      )
    `);

    // =====================================
    // ATTENDANCE RECORD INDEXES
    // =====================================

    await queryRunner.query(`
      CREATE INDEX "IDX_attendance_record_session"
      ON "attendance_records" ("session_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_attendance_record_enrollment"
      ON "attendance_records" ("enrollment_id")
    `);
  }

  // =====================================
  // ROLLBACK ATTENDANCE TABLES
  // =====================================

  public async down(
    queryRunner: QueryRunner,
  ): Promise<void> {

    // =====================================
    // DROP ATTENDANCE RECORDS
    // =====================================

    await queryRunner.query(`
      DROP TABLE "attendance_records"
    `);

    await queryRunner.query(`
      DROP TYPE "attendance_records_status_enum"
    `);

    // =====================================
    // DROP ATTENDANCE SESSIONS
    // =====================================

    await queryRunner.query(`
      DROP TABLE "attendance_sessions"
    `);

    await queryRunner.query(`
      DROP TYPE "attendance_sessions_status_enum"
    `);
  }
}
