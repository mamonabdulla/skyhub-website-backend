
import {
  MigrationInterface,
  QueryRunner,
} from 'typeorm';

export class AddStudentAdmission1795400000000
  implements MigrationInterface
{
  name = 'AddStudentAdmission1795400000000';

  public async up(
    queryRunner: QueryRunner,
  ): Promise<void> {
    // =====================================
    // STUDENTS
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "students" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "studentId" varchar NOT NULL,
        "fullName" varchar(150) NOT NULL,
        "phone" varchar(30) NOT NULL,
        "email" varchar(180),
        "alternatePhone" varchar(30),
        "dateOfBirth" date,
        "gender" varchar(30),
        "presentAddress" text,
        "permanentAddress" text,
        "guardianName" varchar(150),
        "guardianPhone" varchar(30),
        "emergencyContact" varchar(30),
        "photo" varchar(255),
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "PK_students_id"
          PRIMARY KEY ("id"),
        CONSTRAINT "UQ_students_studentId"
          UNIQUE ("studentId")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_students_phone"
      ON "students" ("phone")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_students_email"
      ON "students" ("email")
    `);

    // =====================================
    // ADMISSION APPLICATION ENUMS
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "admission_applications_channel_enum"
      AS ENUM (
        'ONLINE',
        'OFFLINE',
        'STAFF_ASSISTED'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "admission_applications_status_enum"
      AS ENUM (
        'ENQUIRY',
        'COUNSELING',
        'APPLICATION_SUBMITTED',
        'MISSING_INFORMATION',
        'ON_HOLD',
        'APPROVED',
        'ENROLLED',
        'REJECTED'
      )
    `);

    // =====================================
    // ADMISSION APPLICATIONS
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "admission_applications" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "applicationId" varchar NOT NULL,
        "fullName" varchar(150) NOT NULL,
        "phone" varchar(30) NOT NULL,
        "email" varchar(180),
        "alternatePhone" varchar(30),
        "dateOfBirth" date,
        "gender" varchar(30),
        "address" text,
        "educationLevel" varchar(150),
        "institution" varchar(180),
        "preferredCourse" varchar(150),
        "referralSource" varchar(100),
        "channel"
          "admission_applications_channel_enum"
          NOT NULL DEFAULT 'ONLINE',
        "status"
          "admission_applications_status_enum"
          NOT NULL DEFAULT 'ENQUIRY',
        "reviewNotes" text,
        "submittedAt" timestamp,
        "approvedAt" timestamp,
        "student_id" uuid,
        "assigned_staff_id" uuid,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "PK_admission_applications_id"
          PRIMARY KEY ("id"),
        CONSTRAINT "UQ_admission_applications_applicationId"
          UNIQUE ("applicationId")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_admissions_phone"
      ON "admission_applications" ("phone")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_admissions_email"
      ON "admission_applications" ("email")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_admissions_status"
      ON "admission_applications" ("status")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_admissions_student"
      ON "admission_applications" ("student_id")
    `);

    await queryRunner.query(`
      ALTER TABLE "admission_applications"
      ADD CONSTRAINT "FK_admissions_student"
      FOREIGN KEY ("student_id")
      REFERENCES "students"("id")
      ON DELETE SET NULL
    `);

    await queryRunner.query(`
      ALTER TABLE "admission_applications"
      ADD CONSTRAINT "FK_admissions_staff"
      FOREIGN KEY ("assigned_staff_id")
      REFERENCES "users"("id")
      ON DELETE SET NULL
    `);

    // =====================================
    // STUDENT EDUCATIONS
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "student_educations" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "student_id" uuid NOT NULL,
        "qualification" varchar(100) NOT NULL,
        "institution" varchar(180),
        "boardOrUniversity" varchar(120),
        "subjectOrGroup" varchar(100),
        "passingYear" varchar(10),
        "result" varchar(30),
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "PK_student_educations_id"
          PRIMARY KEY ("id"),
        CONSTRAINT "FK_student_educations_student"
          FOREIGN KEY ("student_id")
          REFERENCES "students"("id")
          ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_educations_student"
      ON "student_educations" ("student_id")
    `);

    // =====================================
    // STUDENT DOCUMENT ENUM
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "student_documents_status_enum"
      AS ENUM (
        'PENDING',
        'VERIFIED',
        'REJECTED'
      )
    `);

    // =====================================
    // STUDENT DOCUMENTS
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "student_documents" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "student_id" uuid NOT NULL,
        "documentType" varchar(100) NOT NULL,
        "fileName" varchar(255) NOT NULL,
        "storageKey" text NOT NULL,
        "mimeType" varchar(100),
        "status"
          "student_documents_status_enum"
          NOT NULL DEFAULT 'PENDING',
        "verificationNotes" text,
        "verified_by_id" uuid,
        "verifiedAt" timestamp,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "PK_student_documents_id"
          PRIMARY KEY ("id"),
        CONSTRAINT "FK_student_documents_student"
          FOREIGN KEY ("student_id")
          REFERENCES "students"("id")
          ON DELETE CASCADE,
        CONSTRAINT "FK_student_documents_verifier"
          FOREIGN KEY ("verified_by_id")
          REFERENCES "users"("id")
          ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_documents_student"
      ON "student_documents" ("student_id")
    `);

    // =====================================
    // STUDENT ACTIVITY TIMELINE
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "student_activities" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "student_id" uuid NOT NULL,
        "application_id" uuid,
        "activityType" varchar(100) NOT NULL,
        "description" text NOT NULL,
        "metadata" jsonb,
        "performed_by_id" uuid,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_student_activities_id"
          PRIMARY KEY ("id"),
        CONSTRAINT "FK_student_activities_student"
          FOREIGN KEY ("student_id")
          REFERENCES "students"("id")
          ON DELETE CASCADE,
        CONSTRAINT "FK_student_activities_application"
          FOREIGN KEY ("application_id")
          REFERENCES "admission_applications"("id")
          ON DELETE SET NULL,
        CONSTRAINT "FK_student_activities_user"
          FOREIGN KEY ("performed_by_id")
          REFERENCES "users"("id")
          ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_activities_student"
      ON "student_activities" ("student_id")
    `);
  }

  public async down(
    queryRunner: QueryRunner,
  ): Promise<void> {
    await queryRunner.query(`
      DROP TABLE "student_activities"
    `);

    await queryRunner.query(`
      DROP TABLE "student_documents"
    `);

    await queryRunner.query(`
      DROP TYPE "student_documents_status_enum"
    `);

    await queryRunner.query(`
      DROP TABLE "student_educations"
    `);

    await queryRunner.query(`
      DROP TABLE "admission_applications"
    `);

    await queryRunner.query(`
      DROP TYPE "admission_applications_status_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "admission_applications_channel_enum"
    `);

    await queryRunner.query(`
      DROP TABLE "students"
    `);
  }
}
