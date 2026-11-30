import {
  MigrationInterface,
  QueryRunner,
} from 'typeorm';

export class AddStudentLifecycle1796400000000
  implements MigrationInterface
{
  name = 'AddStudentLifecycle1796400000000';

  public async up(
    queryRunner: QueryRunner,
  ): Promise<void> {

    // =====================================
    // STUDENT BUSINESSES
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "public"."student_businesses_businesstype_enum"
      AS ENUM(
        'TRAVEL_AGENCY',
        'AIR_TICKETING',
        'VISA_CONSULTANCY',
        'TOUR_OPERATOR',
        'HAJJ_UMRAH',
        'ONLINE_TRAVEL_BUSINESS',
        'OTHER'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "public"."student_businesses_source_enum"
      AS ENUM(
        'ACADEMY_SUPPORTED',
        'SELF_MANAGED',
        'PARTNERSHIP',
        'OTHER'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "public"."student_businesses_status_enum"
      AS ENUM(
        'PLANNING',
        'ACTIVE',
        'ON_HOLD',
        'CLOSED'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "student_businesses" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),

        "businessName" varchar(200) NOT NULL,

        "businessType"
          "public"."student_businesses_businesstype_enum"
          NOT NULL,

        "source"
          "public"."student_businesses_source_enum"
          NOT NULL DEFAULT 'SELF_MANAGED',

        "status"
          "public"."student_businesses_status_enum"
          NOT NULL DEFAULT 'PLANNING',

        "startedOn" date,
        "closedOn" date,

        "officeAddress" text,
        "businessPhone" varchar(30),
        "businessEmail" varchar(180),

        "website" varchar(500),
        "facebookPage" varchar(500),

        "tradeLicenseNumber" varchar(100),
        "civilAviationRegistration" varchar(100),
        "iataNumber" varchar(100),

        "closureReason" text,
        "notes" text,

        "createdById" uuid,
        "updatedById" uuid,

        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),

        "student_id" uuid NOT NULL,

        CONSTRAINT "CHK_student_business_status_dates"
        CHECK (
          (
            "status" = 'PLANNING'
            AND "closedOn" IS NULL
          )
          OR
          (
            "status" IN ('ACTIVE', 'ON_HOLD')
            AND "startedOn" IS NOT NULL
            AND "closedOn" IS NULL
          )
          OR
          (
            "status" = 'CLOSED'
            AND "startedOn" IS NOT NULL
            AND "closedOn" IS NOT NULL
          )
        ),

        CONSTRAINT "CHK_student_business_dates"
        CHECK (
          "closedOn" IS NULL
          OR (
            "startedOn" IS NOT NULL
            AND "closedOn" >= "startedOn"
          )
        ),

        CONSTRAINT "PK_eed1a1d8a242c44802f78f4c349"
        PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_business_student"
      ON "student_businesses" ("student_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_business_status"
      ON "student_businesses" ("status")
    `);

    // =====================================
    // STUDENT BUSINESS SUPPORTS
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "public"."student_business_supports_supporttype_enum"
      AS ENUM(
        'BUSINESS_GUIDANCE',
        'TRADE_LICENSE',
        'CIVIL_AVIATION',
        'IATA_SUPPORT',
        'GDS_SUB_ID',
        'AIR_TICKET_SUPPLY',
        'VISA_PROCESSING',
        'HOTEL_RESERVATION',
        'HAJJ_UMRAH_SUPPORT',
        'SKYBOOKS',
        'SKYTRADE',
        'SKYMULATOR',
        'TECHNICAL_SUPPORT',
        'MARKETING_SUPPORT',
        'OTHER'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "public"."student_business_supports_status_enum"
      AS ENUM(
        'REQUESTED',
        'IN_PROGRESS',
        'COMPLETED',
        'CANCELLED'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "student_business_supports" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),

        "supportType"
          "public"."student_business_supports_supporttype_enum"
          NOT NULL,

        "title" varchar(200) NOT NULL,

        "description" text,

        "status"
          "public"."student_business_supports_status_enum"
          NOT NULL DEFAULT 'REQUESTED',

        "requestedOn" date NOT NULL,
        "completedOn" date,

        "assignedToId" uuid,

        "outcome" text,
        "notes" text,

        "createdById" uuid,
        "updatedById" uuid,

        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),

        "business_id" uuid NOT NULL,

        CONSTRAINT "CHK_student_business_support_status_dates"
        CHECK (
          (
            "status" = 'COMPLETED'
            AND "completedOn" IS NOT NULL
          )
          OR
          (
            "status" <> 'COMPLETED'
            AND "completedOn" IS NULL
          )
        ),

        CONSTRAINT "CHK_student_business_support_dates"
        CHECK (
          "completedOn" IS NULL
          OR "completedOn" >= "requestedOn"
        ),

        CONSTRAINT "PK_6789cc86c275f56180d4c6360e4"
        PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_business_support_business"
      ON "student_business_supports" ("business_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_business_support_status"
      ON "student_business_supports" ("status")
    `);

    // =====================================
    // STUDENT CERTIFICATES
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "public"."student_certificates_status_enum"
      AS ENUM(
        'ISSUED',
        'REVOKED'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "student_certificates" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),

        "certificateNumber" varchar(100) NOT NULL,

        "studentName" varchar(150) NOT NULL,
        "courseName" varchar(200) NOT NULL,
        "batchCode" varchar(100) NOT NULL,

        "courseCompletedOn" date NOT NULL,
        "issuedOn" date NOT NULL,

        "status"
          "public"."student_certificates_status_enum"
          NOT NULL DEFAULT 'ISSUED',

        "notes" text,

        "issuedById" uuid,

        "revokedAt" timestamptz,
        "revokedById" uuid,
        "revocationReason" text,

        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),

        "enrollment_id" uuid NOT NULL,
        "final_result_id" uuid NOT NULL,

        CONSTRAINT "UQ_student_certificate_enrollment"
        UNIQUE ("enrollment_id"),

        CONSTRAINT "PK_c551d228f585caf5a0cbb5a0cb1"
        PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_student_certificate_number"
      ON "student_certificates" ("certificateNumber")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_certificate_status"
      ON "student_certificates" ("status")
    `);

    // =====================================
    // STUDENT EMPLOYMENTS
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "public"."student_employments_employmenttype_enum"
      AS ENUM(
        'FULL_TIME',
        'PART_TIME',
        'INTERNSHIP',
        'CONTRACT',
        'FREELANCE',
        'OTHER'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "public"."student_employments_source_enum"
      AS ENUM(
        'ACADEMY_PLACEMENT',
        'ACADEMY_REFERRAL',
        'SELF_MANAGED',
        'OTHER'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "public"."student_employments_status_enum"
      AS ENUM(
        'WORKING',
        'RESIGNED',
        'TERMINATED',
        'CONTRACT_ENDED'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "student_employments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),

        "companyName" varchar(200) NOT NULL,
        "designation" varchar(150) NOT NULL,

        "department" varchar(150),
        "officeLocation" varchar(255),

        "employmentType"
          "public"."student_employments_employmenttype_enum"
          NOT NULL DEFAULT 'FULL_TIME',

        "source"
          "public"."student_employments_source_enum"
          NOT NULL DEFAULT 'SELF_MANAGED',

        "joiningDate" date NOT NULL,
        "leavingDate" date,

        "status"
          "public"."student_employments_status_enum"
          NOT NULL DEFAULT 'WORKING',

        "monthlySalary" numeric(12,2),

        "salaryCurrency" varchar(3)
          NOT NULL DEFAULT 'BDT',

        "contactPerson" varchar(150),
        "contactPhone" varchar(30),

        "leavingReason" text,
        "notes" text,

        "createdById" uuid,
        "updatedById" uuid,

        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),

        "student_id" uuid NOT NULL,

        CONSTRAINT "CHK_student_employment_status_dates"
        CHECK (
          (
            "status" = 'WORKING'
            AND "leavingDate" IS NULL
          )
          OR
          (
            "status" <> 'WORKING'
            AND "leavingDate" IS NOT NULL
          )
        ),

        CONSTRAINT "CHK_student_employment_dates"
        CHECK (
          "leavingDate" IS NULL
          OR "leavingDate" >= "joiningDate"
        ),

        CONSTRAINT "PK_4237f3bc39ff9a64dfa7967a2d3"
        PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_employment_student"
      ON "student_employments" ("student_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_employment_joining_date"
      ON "student_employments" ("joiningDate")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_employment_status"
      ON "student_employments" ("status")
    `);

    // =====================================
    // STUDENT FOLLOW-UPS
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "public"."student_follow_ups_followuptype_enum"
      AS ENUM(
        'GENERAL',
        'TRAINING',
        'COURSE_COMPLETION',
        'FINAL_EXAMINATION',
        'CERTIFICATE',
        'JOB_PLACEMENT',
        'EMPLOYMENT',
        'BUSINESS',
        'BUSINESS_SUPPORT',
        'ALUMNI',
        'OTHER'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "public"."student_follow_ups_channel_enum"
      AS ENUM(
        'PHONE_CALL',
        'WHATSAPP',
        'EMAIL',
        'IN_PERSON',
        'MESSENGER',
        'SMS',
        'OTHER'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "public"."student_follow_ups_priority_enum"
      AS ENUM(
        'LOW',
        'NORMAL',
        'HIGH',
        'URGENT'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "public"."student_follow_ups_status_enum"
      AS ENUM(
        'PENDING',
        'COMPLETED',
        'CANCELLED'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "public"."student_follow_ups_outcome_enum"
      AS ENUM(
        'CONTACTED',
        'NO_RESPONSE',
        'CALLBACK_REQUESTED',
        'RESOLVED',
        'SUPPORT_REQUIRED',
        'OTHER'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "student_follow_ups" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),

        "title" varchar(200) NOT NULL,

        "followUpType"
          "public"."student_follow_ups_followuptype_enum"
          NOT NULL DEFAULT 'GENERAL',

        "channel"
          "public"."student_follow_ups_channel_enum",

        "priority"
          "public"."student_follow_ups_priority_enum"
          NOT NULL DEFAULT 'NORMAL',

        "status"
          "public"."student_follow_ups_status_enum"
          NOT NULL DEFAULT 'PENDING',

        "scheduledOn" date NOT NULL,

        "contactedAt" timestamptz,

        "outcome"
          "public"."student_follow_ups_outcome_enum",

        "notes" text,

        "nextFollowUpOn" date,

        "assignedToId" uuid,

        "completedAt" timestamptz,
        "completedById" uuid,

        "cancellationReason" text,

        "createdById" uuid,
        "updatedById" uuid,

        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),

        "student_id" uuid NOT NULL,

        CONSTRAINT "CHK_student_follow_up_completion"
        CHECK (
          (
            "status" = 'COMPLETED'
            AND "completedAt" IS NOT NULL
            AND "outcome" IS NOT NULL
          )
          OR
          (
            "status" <> 'COMPLETED'
            AND "completedAt" IS NULL
          )
        ),

        CONSTRAINT "PK_1062f95f361460822659e949b40"
        PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_follow_up_student"
      ON "student_follow_ups" ("student_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_follow_up_priority"
      ON "student_follow_ups" ("priority")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_follow_up_status"
      ON "student_follow_ups" ("status")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_follow_up_scheduled_date"
      ON "student_follow_ups" ("scheduledOn")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_student_follow_up_assigned_to"
      ON "student_follow_ups" ("assignedToId")
    `);

    // =====================================
    // NEW FOREIGN KEY CONSTRAINTS
    // =====================================

    await queryRunner.query(`
      ALTER TABLE "student_businesses"
      ADD CONSTRAINT "FK_ff283dfd79bc9f7df842f4b9e90"
      FOREIGN KEY ("student_id")
      REFERENCES "students"("id")
      ON DELETE RESTRICT
      ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE "student_business_supports"
      ADD CONSTRAINT "FK_d5bee09f4ec488932e3834b674c"
      FOREIGN KEY ("business_id")
      REFERENCES "student_businesses"("id")
      ON DELETE RESTRICT
      ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE "student_certificates"
      ADD CONSTRAINT "FK_8121c517feb52653a5256db8494"
      FOREIGN KEY ("enrollment_id")
      REFERENCES "course_enrollments"("id")
      ON DELETE RESTRICT
      ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE "student_certificates"
      ADD CONSTRAINT "FK_441017f468d2617e2bc0c7977b1"
      FOREIGN KEY ("final_result_id")
      REFERENCES "course_final_results"("id")
      ON DELETE RESTRICT
      ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE "student_employments"
      ADD CONSTRAINT "FK_3a8b66c7e3b06f035048a95305a"
      FOREIGN KEY ("student_id")
      REFERENCES "students"("id")
      ON DELETE RESTRICT
      ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      ALTER TABLE "student_follow_ups"
      ADD CONSTRAINT "FK_299f93ee152828b088472687733"
      FOREIGN KEY ("student_id")
      REFERENCES "students"("id")
      ON DELETE RESTRICT
      ON UPDATE NO ACTION
    `);
  }

  // =====================================
  // ROLLBACK
  // WARNING: Deletes lifecycle data
  // =====================================

  public async down(
    queryRunner: QueryRunner,
  ): Promise<void> {

    await queryRunner.query(`
      DROP TABLE "student_follow_ups"
    `);

    await queryRunner.query(`
      DROP TYPE "public"."student_follow_ups_outcome_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "public"."student_follow_ups_status_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "public"."student_follow_ups_priority_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "public"."student_follow_ups_channel_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "public"."student_follow_ups_followuptype_enum"
    `);

    await queryRunner.query(`
      DROP TABLE "student_employments"
    `);

    await queryRunner.query(`
      DROP TYPE "public"."student_employments_status_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "public"."student_employments_source_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "public"."student_employments_employmenttype_enum"
    `);

    await queryRunner.query(`
      DROP TABLE "student_certificates"
    `);

    await queryRunner.query(`
      DROP TYPE "public"."student_certificates_status_enum"
    `);

    await queryRunner.query(`
      DROP TABLE "student_business_supports"
    `);

    await queryRunner.query(`
      DROP TYPE "public"."student_business_supports_status_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "public"."student_business_supports_supporttype_enum"
    `);

    await queryRunner.query(`
      DROP TABLE "student_businesses"
    `);

    await queryRunner.query(`
      DROP TYPE "public"."student_businesses_status_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "public"."student_businesses_source_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "public"."student_businesses_businesstype_enum"
    `);
  }
}