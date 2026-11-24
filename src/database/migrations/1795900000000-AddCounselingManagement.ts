
import {
  MigrationInterface,
  QueryRunner,
} from 'typeorm';

import { User } from '../../modules/user/entities/user.entity';

import { Student } from '../../modules/student/entities/student.entity';

import { AdmissionApplication } from '../../modules/admission/entities/admission-application.entity';

// =====================================
// COUNSELING MANAGEMENT MIGRATION
// =====================================

export class AddCounselingManagement1795900000000
  implements MigrationInterface
{
  name = 'AddCounselingManagement1795900000000';

  // =====================================
  // QUOTE DATABASE TABLE NAMES
  // =====================================

  private quotePath(value: string): string {
    return value
      .split('.')
      .map(
        (part) =>
          `"${part.replace(/"/g, '""')}"`,
      )
      .join('.');
  }

  // =====================================
  // CREATE TABLES
  // =====================================

  public async up(
    queryRunner: QueryRunner,
  ): Promise<void> {

    // Resolve existing table names from
    // registered TypeORM entity metadata.

    const userTable = this.quotePath(
      queryRunner.connection.getMetadata(User).tablePath,
    );

    const studentTable = this.quotePath(
      queryRunner.connection.getMetadata(Student).tablePath,
    );

    const admissionTable = this.quotePath(
      queryRunner.connection.getMetadata(
        AdmissionApplication,
      ).tablePath,
    );

    // =====================================
    // COUNSELING RECORD ENUMS
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "counseling_records_source_enum"
      AS ENUM (
        'WALK_IN',
        'PHONE',
        'WHATSAPP',
        'FACEBOOK',
        'WEBSITE',
        'REFERRAL',
        'OTHER'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "counseling_records_status_enum"
      AS ENUM (
        'NEW',
        'CONTACTED',
        'INTERESTED',
        'FOLLOW_UP',
        'ADMITTED',
        'NOT_INTERESTED',
        'CLOSED'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "counseling_records_priority_enum"
      AS ENUM (
        'LOW',
        'MEDIUM',
        'HIGH'
      )
    `);

    // =====================================
    // COUNSELING RECORDS TABLE
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "counseling_records" (
        "id" uuid NOT NULL
          DEFAULT uuid_generate_v4(),

        "phone" varchar(30) NOT NULL,

        "fullName" varchar(180) NOT NULL,

        "email" varchar(180),

        "interestedCourse" varchar(180),

        "source" "counseling_records_source_enum"
          NOT NULL DEFAULT 'OTHER',

        "status" "counseling_records_status_enum"
          NOT NULL DEFAULT 'NEW',

        "priority" "counseling_records_priority_enum"
          NOT NULL DEFAULT 'MEDIUM',

        "assigned_counselor_id" uuid,

        "admission_application_id" uuid,

        "student_id" uuid,

        "notes" text,

        "createdById" uuid,

        "createdAt" timestamp
          NOT NULL DEFAULT now(),

        "updatedAt" timestamp
          NOT NULL DEFAULT now(),

        CONSTRAINT "PK_counseling_records"
          PRIMARY KEY ("id"),

        CONSTRAINT "FK_counseling_assigned_counselor"
          FOREIGN KEY ("assigned_counselor_id")
          REFERENCES ${userTable}("id")
          ON DELETE SET NULL,

        CONSTRAINT "FK_counseling_admission_application"
          FOREIGN KEY ("admission_application_id")
          REFERENCES ${admissionTable}("id")
          ON DELETE SET NULL,

        CONSTRAINT "FK_counseling_student"
          FOREIGN KEY ("student_id")
          REFERENCES ${studentTable}("id")
          ON DELETE SET NULL
      )
    `);

    // =====================================
    // COUNSELING RECORD INDEXES
    // =====================================

    await queryRunner.query(`
      CREATE INDEX "IDX_counseling_phone"
      ON "counseling_records" ("phone")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_counseling_status"
      ON "counseling_records" ("status")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_counseling_assigned_counselor"
      ON "counseling_records"
      ("assigned_counselor_id")
    `);

    // =====================================
    // FOLLOW-UP ENUMS
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "counseling_follow_ups_method_enum"
      AS ENUM (
        'PHONE',
        'WHATSAPP',
        'SMS',
        'EMAIL',
        'IN_PERSON',
        'OTHER'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "counseling_follow_ups_status_enum"
      AS ENUM (
        'PENDING',
        'COMPLETED',
        'MISSED',
        'CANCELLED'
      )
    `);

    // =====================================
    // COUNSELING FOLLOW-UPS TABLE
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "counseling_follow_ups" (
        "id" uuid NOT NULL
          DEFAULT uuid_generate_v4(),

        "counseling_id" uuid NOT NULL,

        "scheduledAt" timestamptz NOT NULL,

        "method" "counseling_follow_ups_method_enum"
          NOT NULL DEFAULT 'PHONE',

        "status" "counseling_follow_ups_status_enum"
          NOT NULL DEFAULT 'PENDING',

        "completedAt" timestamptz,

        "outcome" text,

        "notes" text,

        "nextAction" text,

        "handled_by_id" uuid,

        "createdById" uuid,

        "createdAt" timestamp
          NOT NULL DEFAULT now(),

        "updatedAt" timestamp
          NOT NULL DEFAULT now(),

        CONSTRAINT "PK_counseling_follow_ups"
          PRIMARY KEY ("id"),

        CONSTRAINT "FK_counseling_followup_record"
          FOREIGN KEY ("counseling_id")
          REFERENCES "counseling_records"("id")
          ON DELETE RESTRICT,

        CONSTRAINT "FK_counseling_followup_handler"
          FOREIGN KEY ("handled_by_id")
          REFERENCES ${userTable}("id")
          ON DELETE SET NULL
      )
    `);

    // =====================================
    // FOLLOW-UP INDEXES
    // =====================================

    await queryRunner.query(`
      CREATE INDEX "IDX_counseling_followup_record"
      ON "counseling_follow_ups"
      ("counseling_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_counseling_followup_schedule"
      ON "counseling_follow_ups"
      ("scheduledAt")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_counseling_followup_status"
      ON "counseling_follow_ups"
      ("status")
    `);

    // =====================================
    // SUPPORT TICKET ENUMS
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "student_support_tickets_category_enum"
      AS ENUM (
        'ACADEMIC',
        'ATTENDANCE',
        'FINANCE',
        'TECHNICAL',
        'COURSE_ACCESS',
        'CERTIFICATE',
        'OTHER'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "student_support_tickets_status_enum"
      AS ENUM (
        'OPEN',
        'IN_PROGRESS',
        'RESOLVED',
        'CLOSED'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "student_support_tickets_priority_enum"
      AS ENUM (
        'LOW',
        'MEDIUM',
        'HIGH',
        'URGENT'
      )
    `);

    // =====================================
    // STUDENT SUPPORT TICKETS TABLE
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "student_support_tickets" (
        "id" uuid NOT NULL
          DEFAULT uuid_generate_v4(),

        "student_id" uuid NOT NULL,

        "subject" varchar(200) NOT NULL,

        "category" "student_support_tickets_category_enum"
          NOT NULL DEFAULT 'OTHER',

        "description" text NOT NULL,

        "status" "student_support_tickets_status_enum"
          NOT NULL DEFAULT 'OPEN',

        "priority" "student_support_tickets_priority_enum"
          NOT NULL DEFAULT 'MEDIUM',

        "assigned_to_id" uuid,

        "resolutionNotes" text,

        "resolvedAt" timestamptz,

        "closedAt" timestamptz,

        "createdById" uuid,

        "createdAt" timestamp
          NOT NULL DEFAULT now(),

        "updatedAt" timestamp
          NOT NULL DEFAULT now(),

        CONSTRAINT "PK_student_support_tickets"
          PRIMARY KEY ("id"),

        CONSTRAINT "FK_student_support_student"
          FOREIGN KEY ("student_id")
          REFERENCES ${studentTable}("id")
          ON DELETE RESTRICT,

        CONSTRAINT "FK_student_support_assigned"
          FOREIGN KEY ("assigned_to_id")
          REFERENCES ${userTable}("id")
          ON DELETE SET NULL
      )
    `);

    // =====================================
    // SUPPORT TICKET INDEXES
    // =====================================

    await queryRunner.query(`
      CREATE INDEX "IDX_student_support_student"
      ON "student_support_tickets"
      ("student_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_support_status"
      ON "student_support_tickets"
      ("status")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_support_assigned"
      ON "student_support_tickets"
      ("assigned_to_id")
    `);
  }

  // =====================================
  // ROLLBACK
  // =====================================

  public async down(
    queryRunner: QueryRunner,
  ): Promise<void> {

    // Drop child tables first.

    await queryRunner.query(`
      DROP TABLE "student_support_tickets"
    `);

    await queryRunner.query(`
      DROP TABLE "counseling_follow_ups"
    `);

    await queryRunner.query(`
      DROP TABLE "counseling_records"
    `);

    // Drop enums after tables.

    await queryRunner.query(`
      DROP TYPE "student_support_tickets_priority_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "student_support_tickets_status_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "student_support_tickets_category_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "counseling_follow_ups_status_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "counseling_follow_ups_method_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "counseling_records_priority_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "counseling_records_status_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "counseling_records_source_enum"
    `);
  }
}
