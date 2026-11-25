import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDepartmentPermissionSchema1796100000000
  implements MigrationInterface
{
  name = 'AddDepartmentPermissionSchema1796100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ========================================
    // DEPARTMENTS
    // ========================================

    await queryRunner.query(`
      CREATE TABLE "departments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying NOT NULL,
        "description" character varying,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),

        CONSTRAINT "UQ_8681da666ad9699d568b3e91064"
          UNIQUE ("name"),

        CONSTRAINT "PK_839517a681a86bb84cbcc6a1e9d"
          PRIMARY KEY ("id")
      )
    `);

    // ========================================
    // USER ACCESS
    // ========================================

    await queryRunner.query(`
      CREATE TABLE "user_access" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid,
        "department_id" uuid,

        CONSTRAINT "REL_ef280129d58c9c4e0a0536bace"
          UNIQUE ("user_id"),

        CONSTRAINT "PK_9404e012dec46d1faa719fd9bd7"
          PRIMARY KEY ("id"),

        CONSTRAINT "FK_ef280129d58c9c4e0a0536bace1"
          FOREIGN KEY ("user_id")
          REFERENCES "users"("id")
          ON DELETE CASCADE
          ON UPDATE NO ACTION,

        CONSTRAINT "FK_112b037625b2baabd47b1e5499c"
          FOREIGN KEY ("department_id")
          REFERENCES "departments"("id")
          ON DELETE SET NULL
          ON UPDATE NO ACTION
      )
    `);

    // ========================================
    // DEPARTMENT PERMISSIONS
    // ========================================

    await queryRunner.query(`
      CREATE TABLE "department_permissions" (
        "department_id" uuid NOT NULL,
        "permission_id" uuid NOT NULL,

        CONSTRAINT "PK_251eca408083656bd32934072fc"
          PRIMARY KEY ("department_id", "permission_id"),

        CONSTRAINT "FK_6a604945ba103f0e74f996cdc3b"
          FOREIGN KEY ("department_id")
          REFERENCES "departments"("id")
          ON DELETE CASCADE
          ON UPDATE CASCADE,

        CONSTRAINT "FK_39e312446f4735d5bda8497ed13"
          FOREIGN KEY ("permission_id")
          REFERENCES "permissions"("id")
          ON DELETE CASCADE
          ON UPDATE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_6a604945ba103f0e74f996cdc3"
      ON "department_permissions" ("department_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_39e312446f4735d5bda8497ed1"
      ON "department_permissions" ("permission_id")
    `);

    // ========================================
    // USER ACCESS PERMISSIONS
    // ========================================

    await queryRunner.query(`
      CREATE TABLE "user_access_permissions" (
        "user_access_id" uuid NOT NULL,
        "permission_id" uuid NOT NULL,

        CONSTRAINT "PK_50644277f22198c845a5ab483de"
          PRIMARY KEY ("user_access_id", "permission_id"),

        CONSTRAINT "FK_0a90effef8ce7ccea653d3ef83a"
          FOREIGN KEY ("user_access_id")
          REFERENCES "user_access"("id")
          ON DELETE CASCADE
          ON UPDATE CASCADE,

        CONSTRAINT "FK_903fe9a5096c2c189797c7a1b1d"
          FOREIGN KEY ("permission_id")
          REFERENCES "permissions"("id")
          ON DELETE CASCADE
          ON UPDATE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_0a90effef8ce7ccea653d3ef83"
      ON "user_access_permissions" ("user_access_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_903fe9a5096c2c189797c7a1b1"
      ON "user_access_permissions" ("permission_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE "user_access_permissions"
    `);

    await queryRunner.query(`
      DROP TABLE "department_permissions"
    `);

    await queryRunner.query(`
      DROP TABLE "user_access"
    `);

    await queryRunner.query(`
      DROP TABLE "departments"
    `);
  }
}