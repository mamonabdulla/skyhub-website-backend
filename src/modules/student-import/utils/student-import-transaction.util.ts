import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';

import {
  DataSource,
  EntityManager,
} from 'typeorm';

import {
  AcademyCourse,
} from '../../course/entities/course.entity';

import {
  ValidatedStudentImportRow,
  StudentImportRowStatus,
  StudentImportResult,
  StudentImportResultSummary,
  StudentImportIssue,
} from '../interfaces/student-import.interface';

import {
  STUDENT_IMPORT_CONFIG,
} from './student-import.constants';

import {
  validateStudentImportDuplicates,
} from './student-import-duplicate.validator';

import {
  validateStudentImportCourses,
  lockStudentImportBatches,
} from './student-import-course.validator';

import {
  buildStudentImportPreviewSummary,
} from './student-import-row.validator';

import {
  generateStudentImportValidationHash,
} from './student-import-hash.util';

import {
  createImportedStudent,
  assertStudentImportTransaction,
} from './student-import-persistence.util';

import {
  createImportedAdmission,
} from './student-import-admission.persistence';

import {
  createImportedEducations,
} from './student-import-education.persistence';

import {
  createImportedEnrollments,
} from './student-import-enrollment.persistence';

import {
  createStudentImportActivities,
} from './student-import-activity.persistence';

import {
  createStudentImportHistory,
  completeStudentImportHistory,
  sanitizeStudentImportIssues,
} from './student-import-history.persistence';

// ========================================
// IMPORT TRANSACTION INPUT
// ========================================

export interface StudentImportTransactionInput {
  importId: string;

  fileName: string;

  fileHash: string;

  actorId: string;

  expectedValidationHash: string;

  expiresAt: number;

  rows: ValidatedStudentImportRow[];
}

// ========================================
// CREATE EMPTY RESULT SUMMARY
// ========================================

function createImportResultSummary(
  totalRows: number,
): StudentImportResultSummary {
  return {
    totalRows,

    successfulRows: 0,

    duplicateRows: 0,

    failedRows: 0,

    createdStudents: 0,

    createdAdmissions: 0,

    createdEducationRecords: 0,

    createdEnrollments: 0,
  };
}

// ========================================
// VERIFY PREVIEW EXPIRATION
// ========================================

function assertPreviewNotExpired(
  expiresAt: number,
): void {
  if (
    !Number.isSafeInteger(expiresAt) ||

    expiresAt <= Date.now()
  ) {
    throw new ConflictException(
      'Student import preview has expired. Generate a new preview.',
    );
  }
}

// ========================================
// LOCK ALL STUDENT IDENTITIES
// ========================================

async function lockAllImportIdentities(
  manager: EntityManager,

  rows: ValidatedStudentImportRow[],
): Promise<void> {
  assertStudentImportTransaction(
    manager,
  );

  const identityKeys =
    new Set<string>();

  for (const row of rows) {
    if (
      row.status !==
      StudentImportRowStatus.VALID
    ) {
      continue;
    }

    if (row.student.phone) {
      identityKeys.add(
        `student-phone:${row.student.phone}`,
      );
    }

    if (row.student.email) {
      identityKeys.add(
        `student-email:${row.student.email}`,
      );
    }
  }

  const sortedKeys = [
    ...identityKeys,
  ].sort();

  for (const key of sortedKeys) {
    await manager.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',

      [key],
    );
  }
}

// ========================================
// LOCK ALL REFERENCED COURSES
// ========================================

async function lockAllImportCourses(
  manager: EntityManager,

  courseIds: string[],
): Promise<void> {
  assertStudentImportTransaction(
    manager,
  );

  const uniqueCourseIds = [
    ...new Set(courseIds),
  ].sort();

  if (
    uniqueCourseIds.length === 0
  ) {
    return;
  }

  const lockedCourses =
    await manager
      .getRepository(AcademyCourse)
      .createQueryBuilder('course')

      .where(
        'course.id IN (:...courseIds)',
        {
          courseIds:
            uniqueCourseIds,
        },
      )

      .orderBy(
        'course.id',
        'ASC',
      )

      .setLock(
        'pessimistic_write',
      )

      .getMany();

  if (
    lockedCourses.length !==
    uniqueCourseIds.length
  ) {
    throw new ConflictException(
      'Referenced courses have changed. Generate a new preview.',
    );
  }
}

// ========================================
// VERIFY TRANSACTION INPUT
// ========================================

function validateTransactionInput(
  input: StudentImportTransactionInput,
): void {
  if (
    !Array.isArray(input.rows) ||

    input.rows.length === 0 ||

    input.rows.length >
      STUDENT_IMPORT_CONFIG.MAX_ROWS
  ) {
    throw new BadRequestException(
      'Invalid student import rows',
    );
  }

  if (
    typeof input.expectedValidationHash !==
      'string' ||

    !/^[a-f0-9]{64}$/i.test(
      input.expectedValidationHash,
    )
  ) {
    throw new BadRequestException(
      'Invalid student import validation hash',
    );
  }

  const rowNumbers =
    new Set<number>();

  for (const row of input.rows) {
    if (
      !Number.isInteger(row.rowNumber) ||

      row.rowNumber < 2 ||

      row.rowNumber >
        STUDENT_IMPORT_CONFIG.MAX_ROWS + 1 ||

      rowNumbers.has(
        row.rowNumber,
      )
    ) {
      throw new BadRequestException(
        'Invalid or duplicate Excel row number',
      );
    }

    rowNumbers.add(
      row.rowNumber,
    );
  }

  assertPreviewNotExpired(
    input.expiresAt,
  );
}

// ========================================
// EXECUTE STUDENT IMPORT TRANSACTION
// ========================================

export async function executeStudentImportTransaction(
  dataSource: DataSource,

  input: StudentImportTransactionInput,
): Promise<StudentImportResult> {
  // ========================================
  // STEP 1: VALIDATE TRANSACTION INPUT
  // ========================================

  validateTransactionInput(
    input,
  );

  // ========================================
  // STEP 2: START DATABASE TRANSACTION
  // ========================================

  return dataSource.transaction(
    'READ COMMITTED',

    async (manager) => {
      // ====================================
      // STEP 3: CONFIGURE DATABASE TIMEOUTS
      // ====================================

      await manager.query(
        "SET LOCAL lock_timeout = '10s'",
      );

      await manager.query(
        "SET LOCAL statement_timeout = '30s'",
      );

      // ====================================
      // STEP 4: SERIALIZE BULK IMPORTS
      // ====================================

      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',

        ['student-import:global'],
      );

      assertPreviewNotExpired(
        input.expiresAt,
      );

      // ====================================
      // STEP 5: CREATE IMPORT HISTORY
      // AND PREVENT TOKEN REPLAY
      // ====================================

      const history =
        await createStudentImportHistory(
          manager,

          {
            importId:
              input.importId,

            fileName:
              input.fileName,

            fileHash:
              input.fileHash,

            totalRows:
              input.rows.length,

            actorId:
              input.actorId,
          },
        );

      // ====================================
      // STEP 6: SORT ORIGINAL VALIDATED ROWS
      // ====================================

      const originalRows =
        [...input.rows].sort(
          (first, second) =>
            first.rowNumber -
            second.rowNumber,
        );

      // ====================================
      // STEP 7: LOCK STUDENT IDENTITIES
      // ====================================

      await lockAllImportIdentities(
        manager,

        originalRows,
      );

      // ====================================
      // STEP 8: PRELIMINARY DUPLICATE CHECK
      // ====================================

      const preliminaryDuplicates =
        await validateStudentImportDuplicates(
          manager,

          originalRows,
        );

      // ====================================
      // STEP 9: RESOLVE COURSES AND BATCHES
      // ====================================

      const preliminaryCourses =
        await validateStudentImportCourses(
          manager,

          preliminaryDuplicates.rows,
        );

      const courseIds =
        new Set<string>();

      const batchIds =
        new Set<string>();

      for (
        const resolvedEnrollments of
        preliminaryCourses
          .resolvedEnrollments
          .values()
      ) {
        for (
          const enrollment of
          resolvedEnrollments
        ) {
          courseIds.add(
            enrollment.course.id,
          );

          batchIds.add(
            enrollment.batch.id,
          );
        }
      }

      // ====================================
      // STEP 10: LOCK ALL REFERENCED COURSES
      // ====================================

      await lockAllImportCourses(
        manager,

        [...courseIds],
      );

      // ====================================
      // STEP 11: LOCK ALL REFERENCED BATCHES
      // ====================================

      await lockStudentImportBatches(
        manager,

        [...batchIds].sort(),
      );

      // ====================================
      // STEP 12: FINAL DATABASE DUPLICATE
      // VALIDATION AFTER LOCKING
      // ====================================

      const finalDuplicates =
        await validateStudentImportDuplicates(
          manager,

          originalRows,
        );

      // ====================================
      // STEP 13: FINAL COURSE VALIDATION
      // ====================================

      const finalCourses =
        await validateStudentImportCourses(
          manager,

          finalDuplicates.rows,
        );

      const finalRows =
        finalCourses.rows;

      // ====================================
      // STEP 14: VERIFY ALL REQUIRED
      // COURSE AND BATCH LOCKS
      // ====================================

      for (
        const resolvedEnrollments of
        finalCourses
          .resolvedEnrollments
          .values()
      ) {
        for (
          const enrollment of
          resolvedEnrollments
        ) {
          if (
            !courseIds.has(
              enrollment.course.id,
            ) ||

            !batchIds.has(
              enrollment.batch.id,
            )
          ) {
            throw new ConflictException(
              'Course or batch validation has changed. Generate a new preview.',
            );
          }
        }
      }

      // ====================================
      // STEP 15: BUILD FINAL PREVIEW SUMMARY
      // ====================================

      const previewSummary =
        buildStudentImportPreviewSummary(
          finalRows,
        );

      // ====================================
      // STEP 16: REGENERATE VALIDATION HASH
      // ====================================

      const finalValidationHash =
        generateStudentImportValidationHash(
          finalRows,

          previewSummary,

          finalCourses.resolvedEnrollments,
        );

      // ====================================
      // STEP 17: VERIFY PREVIEW INTEGRITY
      // ====================================

      if (
        finalValidationHash !==
        input.expectedValidationHash
      ) {
        throw new ConflictException(
          'Student import validation has changed. Generate a new preview before confirming.',
        );
      }

      assertPreviewNotExpired(
        input.expiresAt,
      );

      // ====================================
      // STEP 18: REQUIRE IMPORTABLE STUDENTS
      // ====================================

      if (
        previewSummary.validRows === 0
      ) {
        throw new BadRequestException(
          'There are no valid students available for import',
        );
      }

      // ====================================
      // STEP 19: INITIALIZE RESULT SUMMARY
      // ====================================

      const summary =
        createImportResultSummary(
          finalRows.length,
        );

      const errors:
        StudentImportIssue[] = [];

      // ====================================
      // STEP 20: PROCESS ALL STUDENT ROWS
      // ====================================

      for (const row of finalRows) {
        // ==================================
        // SKIP DUPLICATE STUDENT
        // ==================================

        if (
          row.status ===
          StudentImportRowStatus.DUPLICATE
        ) {
          summary.duplicateRows++;

          errors.push(
            ...row.errors,
          );

          continue;
        }

        // ==================================
        // SKIP INVALID STUDENT
        // ==================================

        if (
          row.status ===
          StudentImportRowStatus.INVALID
        ) {
          summary.failedRows++;

          errors.push(
            ...row.errors,
          );

          continue;
        }

        // ==================================
        // VERIFY IMPORTABLE ROW
        // ==================================

        if (
          row.status !==
            StudentImportRowStatus.VALID ||

          row.errors.length > 0
        ) {
          throw new ConflictException(
            'Unexpected student import validation status',
          );
        }

        // ==================================
        // CREATE STUDENT PROFILE
        // ==================================

        const student =
          await createImportedStudent(
            manager,

            row,
          );

        // ==================================
        // CREATE ADMISSION RECORD
        // ==================================

        const admission =
          await createImportedAdmission(
            manager,

            row,

            student,
          );

        // ==================================
        // CREATE EDUCATION RECORDS
        // ==================================

        const educations =
          await createImportedEducations(
            manager,

            row,

            student,
          );

        // ==================================
        // GET RESOLVED COURSE ENROLLMENTS
        // ==================================

        const resolvedEnrollments =
          finalCourses
            .resolvedEnrollments
            .get(row.rowNumber) ?? [];

        // ==================================
        // CREATE COURSE ENROLLMENTS
        // ==================================

        const enrollments =
          await createImportedEnrollments(
            manager,

            row,

            student,

            resolvedEnrollments,

            input.actorId,
          );

        // ==================================
        // CREATE ACTIVITY AND EVENT LOGS
        // ==================================

        await createStudentImportActivities(
          manager,

          {
            importId:
              input.importId,

            rowNumber:
              row.rowNumber,

            actorId:
              input.actorId,

            student,

            admission,

            educations,

            enrollments,
          },
        );

        // ==================================
        // UPDATE SUCCESSFUL RECORD COUNTS
        // ==================================

        summary.successfulRows++;

        summary.createdStudents++;

        if (admission) {
          summary.createdAdmissions++;
        }

        summary.createdEducationRecords +=
          educations.length;

        summary.createdEnrollments +=
          enrollments.length;
      }

      // ====================================
      // STEP 21: VERIFY FINAL RECORD COUNTS
      // ====================================

      if (
        summary.successfulRows !==
          previewSummary.validRows ||

        summary.duplicateRows !==
          previewSummary.duplicateRows ||

        summary.failedRows !==
          previewSummary.invalidRows ||

        summary.createdStudents !==
          previewSummary.expectedStudents ||

        summary.createdAdmissions !==
          previewSummary.expectedAdmissions ||

        summary.createdEducationRecords !==
          previewSummary.expectedEducationRecords ||

        summary.createdEnrollments !==
          previewSummary.expectedEnrollments
      ) {
        throw new ConflictException(
          'Final import counts do not match the approved preview',
        );
      }

      // ====================================
      // STEP 22: FINALIZE IMPORT HISTORY
      // ====================================

      const completedHistory =
        await completeStudentImportHistory(
          manager,

          {
            historyId:
              history.id,

            summary,

            errors,
          },
        );

      // ====================================
      // STEP 23: PREPARE SUCCESS MESSAGE
      // ====================================

      const hasSkippedRows =
        summary.duplicateRows > 0 ||

        summary.failedRows > 0;

      const message =
        hasSkippedRows

          ? `${summary.successfulRows} student(s) imported successfully. Duplicate and invalid rows were skipped.`

          : `${summary.successfulRows} student(s) imported successfully.`;

      // ====================================
      // STEP 24: RETURN TRANSACTION RESULT
      // ====================================

      return {
        importId:
          completedHistory.importId,

        message,

        summary,

        errors:
          sanitizeStudentImportIssues(
            errors,
          ),

        completedAt:
          (
            completedHistory.completedAt ??
            new Date()
          ).toISOString(),
      };
    },
  );
}