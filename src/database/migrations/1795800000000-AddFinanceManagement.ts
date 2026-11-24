
import {
  MigrationInterface,
  QueryRunner,
} from 'typeorm';

export class AddFinanceManagement1795800000000
  implements MigrationInterface
{
  name = 'AddFinanceManagement1795800000000';

  // =====================================
  // CREATE FINANCE TABLES
  // =====================================

  public async up(
    queryRunner: QueryRunner,
  ): Promise<void> {

    // =====================================
    // STUDENT FEE ACCOUNTS
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "student_fee_accounts" (
        "id" uuid NOT NULL
          DEFAULT uuid_generate_v4(),

        "enrollment_id" uuid NOT NULL,

        "courseFee" decimal(12, 2) NOT NULL,

        "discountAmount" decimal(12, 2)
          NOT NULL DEFAULT 0.00,

        "dueDate" date,

        "remarks" text,

        "createdById" uuid,

        "createdAt" timestamp
          NOT NULL DEFAULT now(),

        "updatedAt" timestamp
          NOT NULL DEFAULT now(),

        CONSTRAINT "PK_student_fee_accounts_id"
          PRIMARY KEY ("id"),

        CONSTRAINT "UQ_student_fee_account_enrollment"
          UNIQUE ("enrollment_id"),

        CONSTRAINT "CHK_student_fee_valid_amounts"
          CHECK (
            "courseFee" >= 0
            AND "discountAmount" >= 0
            AND "discountAmount" <= "courseFee"
          ),

        CONSTRAINT "FK_student_fee_account_enrollment"
          FOREIGN KEY ("enrollment_id")
          REFERENCES "course_enrollments"("id")
          ON DELETE RESTRICT
      )
    `);

    // =====================================
    // TRANSACTION TYPE ENUM
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "student_fee_transactions_type_enum"
      AS ENUM (
        'PAYMENT',
        'REFUND'
      )
    `);

    // =====================================
    // PAYMENT METHOD ENUM
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "student_fee_transactions_method_enum"
      AS ENUM (
        'CASH',
        'BKASH',
        'NAGAD',
        'BANK_TRANSFER',
        'CARD',
        'OTHER'
      )
    `);

    // =====================================
    // TRANSACTION STATUS ENUM
    // =====================================

    await queryRunner.query(`
      CREATE TYPE "student_fee_transactions_status_enum"
      AS ENUM (
        'POSTED',
        'VOIDED'
      )
    `);

    // =====================================
    // STUDENT FEE TRANSACTIONS
    // =====================================

    await queryRunner.query(`
      CREATE TABLE "student_fee_transactions" (
        "id" uuid NOT NULL
          DEFAULT uuid_generate_v4(),

        "account_id" uuid NOT NULL,

        "type" "student_fee_transactions_type_enum"
          NOT NULL,

        "amount" decimal(12, 2) NOT NULL,

        "method" "student_fee_transactions_method_enum"
          NOT NULL,

        "transactionDate" date NOT NULL,

        "referenceNumber" varchar(120),

        "remarks" text,

        "status" "student_fee_transactions_status_enum"
          NOT NULL DEFAULT 'POSTED',

        "recordedById" uuid,

        "voidedById" uuid,

        "voidedAt" timestamp,

        "voidReason" text,

        "createdAt" timestamp
          NOT NULL DEFAULT now(),

        "updatedAt" timestamp
          NOT NULL DEFAULT now(),

        CONSTRAINT "PK_student_fee_transactions_id"
          PRIMARY KEY ("id"),

        CONSTRAINT "CHK_student_fee_transaction_positive"
          CHECK ("amount" > 0),

        CONSTRAINT "FK_student_fee_transaction_account"
          FOREIGN KEY ("account_id")
          REFERENCES "student_fee_accounts"("id")
          ON DELETE RESTRICT
      )
    `);

    // =====================================
    // INDEX: TRANSACTIONS BY ACCOUNT
    // =====================================

    await queryRunner.query(`
      CREATE INDEX "IDX_student_fee_transaction_account"
      ON "student_fee_transactions" ("account_id")
    `);

    // =====================================
    // INDEX: TRANSACTION DATE
    // =====================================

    await queryRunner.query(`
      CREATE INDEX "IDX_student_fee_transaction_date"
      ON "student_fee_transactions" ("transactionDate")
    `);
  }

  // =====================================
  // ROLLBACK
  // =====================================

  public async down(
    queryRunner: QueryRunner,
  ): Promise<void> {

    // =====================================
    // REMOVE TRANSACTION INDEXES
    // =====================================

    await queryRunner.query(`
      DROP INDEX "IDX_student_fee_transaction_date"
    `);

    await queryRunner.query(`
      DROP INDEX "IDX_student_fee_transaction_account"
    `);

    // =====================================
    // REMOVE TRANSACTION TABLE
    // =====================================

    await queryRunner.query(`
      DROP TABLE "student_fee_transactions"
    `);

    // =====================================
    // REMOVE TRANSACTION ENUMS
    // =====================================

    await queryRunner.query(`
      DROP TYPE "student_fee_transactions_status_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "student_fee_transactions_method_enum"
    `);

    await queryRunner.query(`
      DROP TYPE "student_fee_transactions_type_enum"
    `);

    // =====================================
    // REMOVE FEE ACCOUNTS TABLE
    // =====================================

    await queryRunner.query(`
      DROP TABLE "student_fee_accounts"
    `);
  }
}
