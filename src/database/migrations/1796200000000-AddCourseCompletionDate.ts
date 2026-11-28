import {
  MigrationInterface,
  QueryRunner,
} from 'typeorm';

export class AddCourseCompletionDate1796200000000
  implements MigrationInterface
{
  name = 'AddCourseCompletionDate1796200000000';

  public async up(
    queryRunner: QueryRunner,
  ): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "course_enrollments"
      ADD COLUMN "completedOn" date NULL
    `);
  }

  public async down(
    queryRunner: QueryRunner,
  ): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "course_enrollments"
      DROP COLUMN "completedOn"
    `);
  }
}