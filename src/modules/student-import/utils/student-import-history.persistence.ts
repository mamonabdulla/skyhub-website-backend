import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';

import { EntityManager } from 'typeorm';

import {
  StudentImportHistory,
  StudentImportStatus,
} from '../entities/student-import-history.entity';

import {
  StudentImportIssue,
  StudentImportResultSummary,
} from '../interfaces/student-import.interface';

import {
  STUDENT_IMPORT_CONFIG,
  STUDENT_IMPORT_HEADERS,
  STUDENT_IMPORT_ERROR_CODES,
} from './student-import.constants';

import {
  User,
} from '../../user/entities/user.entity';

import {
  assertStudentImportTransaction,
} from './student-import-persistence.util';

// ========================================
// IMPORT HISTORY INPUT
// ========================================

export interface CreateStudentImportHistoryInput {
  importId: string;

  fileName: string;

  fileHash: string;

  totalRows: number;

  actorId: string;
}

export interface CompleteStudentImportHistoryInput {
  historyId: string;

  summary: StudentImportResultSummary;

  errors: StudentImportIssue[];
}

// ========================================
// SAFE ERROR MESSAGES
// ========================================

const SAFE_ERROR_MESSAGES: Record<string, string> = {
  REQUIRED_FIELD: 'Required information is missing.',

  INVALID_VALUE: 'Invalid field value.',

  INVALID_PHONE: 'Invalid phone number format.',

  INVALID_EMAIL: 'Invalid email address.',

  INVALID_DATE: 'Invalid date.',

  INVALID_STATUS: 'Invalid status.',

  INVALID_AMOUNT: 'Invalid monetary amount.',

  MAX_LENGTH_EXCEEDED: 'Maximum field length exceeded.',

  DUPLICATE_PHONE: 'Duplicate phone number detected.',

  DUPLICATE_EMAIL: 'Duplicate email address detected.',

  DUPLICATE_IN_FILE: 'Duplicate student found in Excel file.',

  DUPLICATE_ENROLLMENT: 'Duplicate course enrollment detected.',

  COURSE_NOT_FOUND: 'Referenced course was not found.',

  BATCH_NOT_FOUND: 'Referenced batch was not found.',

  COURSE_INACTIVE: 'Referenced course is inactive.',

  INVALID_BATCH_STATUS: 'Invalid course batch status.',

  BATCH_CAPACITY_REACHED: 'Course batch capacity has been reached.',

  INVALID_COMPLETION_DATE: 'Invalid course completion date.',

  INVALID_ADMISSION_STATUS: 'Invalid admission status.',

  UNSUPPORTED_FORMULA: 'Excel formula is not supported.',

  DATABASE_ERROR: 'Database operation could not be completed.',
};

// ========================================
// SANITIZE IMPORT ERROR HISTORY
// ========================================

export function sanitizeStudentImportIssues(
  errors: StudentImportIssue[],
): StudentImportIssue[] {
  const allowedFields = new Set<string>(
    STUDENT_IMPORT_HEADERS,
  );

  const allowedCodes = new Set<string>(
    Object.values(
      STUDENT_IMPORT_ERROR_CODES,
    ),
  );

  return errors.map((issue) => {
    const code =
      allowedCodes.has(issue.code)

        ? issue.code

        : 'INVALID_VALUE';

    const field =
      allowedFields.has(issue.field)

        ? issue.field

        : 'Student Row';

    return {
      rowNumber:
        Number.isInteger(issue.rowNumber) &&
        issue.rowNumber >= 2 &&
        issue.rowNumber <=
          STUDENT_IMPORT_CONFIG.MAX_ROWS + 1

          ? issue.rowNumber

          : 0,

      field,

      code,

      message:
        SAFE_ERROR_MESSAGES[code] ??
        'Student import validation failed.',
    };
  });
}

// ========================================
// VALIDATE IMPORT HISTORY SUMMARY
// ========================================

function validateImportHistorySummary(
  summary: StudentImportResultSummary,
): void {
  const values = [
    summary.totalRows,
    summary.successfulRows,
    summary.duplicateRows,
    summary.failedRows,
    summary.createdStudents,
    summary.createdAdmissions,
    summary.createdEducationRecords,
    summary.createdEnrollments,
  ];

  if (
    values.some(
      (value) =>
        !Number.isSafeInteger(value) ||
        value < 0,
    )
  ) {
    throw new BadRequestException(
      'Invalid student import summary',
    );
  }

  if (
    summary.totalRows < 1 ||

    summary.totalRows >
      STUDENT_IMPORT_CONFIG.MAX_ROWS
  ) {
    throw new BadRequestException(
      'Invalid student import row count',
    );
  }

  if (
    summary.successfulRows +
      summary.duplicateRows +
      summary.failedRows !==
    summary.totalRows
  ) {
    throw new BadRequestException(
      'Student import summary row counts do not match',
    );
  }

  if (
    summary.createdStudents !==
    summary.successfulRows
  ) {
    throw new BadRequestException(
      'Student creation count does not match successful rows',
    );
  }

  if (
    summary.createdAdmissions >
    summary.createdStudents
  ) {
    throw new BadRequestException(
      'Invalid imported admission count',
    );
  }

  if (
    summary.createdEducationRecords >
    summary.createdStudents *
      STUDENT_IMPORT_CONFIG.MAX_EDUCATION_RECORDS
  ) {
    throw new BadRequestException(
      'Invalid imported education record count',
    );
  }

  if (
    summary.createdEnrollments >
    summary.createdStudents *
      STUDENT_IMPORT_CONFIG.MAX_ENROLLMENT_RECORDS
  ) {
    throw new BadRequestException(
      'Invalid imported enrollment count',
    );
  }
}

// ========================================
// RESOLVE FINAL IMPORT STATUS
// ========================================

export function resolveStudentImportStatus(
  summary: StudentImportResultSummary,
): StudentImportStatus {
  validateImportHistorySummary(
    summary,
  );

  if (
    summary.successfulRows === 0
  ) {
    return StudentImportStatus.FAILED;
  }

  if (
    summary.successfulRows ===
      summary.totalRows &&

    summary.duplicateRows === 0 &&

    summary.failedRows === 0
  ) {
    return StudentImportStatus.COMPLETED;
  }

  return StudentImportStatus.PARTIAL;
}

// ========================================
// CREATE PROCESSING IMPORT HISTORY
// ========================================

export async function createStudentImportHistory(
  manager: EntityManager,

  input: CreateStudentImportHistoryInput,
): Promise<StudentImportHistory> {
  // ========================================
  // STEP 1: REQUIRE ACTIVE TRANSACTION
  // ========================================

  assertStudentImportTransaction(
    manager,
  );

  // ========================================
  // STEP 2: VALIDATE IMPORT IDENTIFIER
  // ========================================

  if (
    typeof input.importId !== 'string' ||

    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      input.importId,
    )
  ) {
    throw new BadRequestException(
      'Invalid student import ID',
    );
  }

  // ========================================
  // STEP 3: VALIDATE FILE HASH
  // ========================================

  if (
    typeof input.fileHash !== 'string' ||

    !/^[a-f0-9]{64}$/i.test(
      input.fileHash,
    )
  ) {
    throw new BadRequestException(
      'Invalid student import file hash',
    );
  }

  // ========================================
  // STEP 4: VALIDATE FILE NAME
  // ========================================

  if (
    typeof input.fileName !== 'string' ||

    !input.fileName.trim() ||

    input.fileName.length > 255 ||

    /[\/\\\u0000-\u001f\u007f]/.test(
      input.fileName,
    ) ||

    !input.fileName
      .toLowerCase()
      .endsWith('.xlsx')
  ) {
    throw new BadRequestException(
      'Invalid student import file name',
    );
  }

  // ========================================
  // STEP 5: VALIDATE TOTAL ROWS
  // ========================================

  if (
    !Number.isSafeInteger(
      input.totalRows,
    ) ||

    input.totalRows < 1 ||

    input.totalRows >
      STUDENT_IMPORT_CONFIG.MAX_ROWS
  ) {
    throw new BadRequestException(
      'Invalid student import row count',
    );
  }

  // ========================================
  // STEP 6: VERIFY IMPORTING USER
  // ========================================

  if (
    typeof input.actorId !== 'string' ||

    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      input.actorId,
    )
  ) {
    throw new BadRequestException(
      'Invalid student import user',
    );
  }

  const actor =
    await manager
      .getRepository(User)
      .findOne({
        where: {
          id: input.actorId,
        },

        select: {
          id: true,
        },
      });

  if (!actor) {
    throw new BadRequestException(
      'Student import user no longer exists',
    );
  }

  // ========================================
  // STEP 7: LOCK IMPORT IDENTIFIER
  // ========================================

  await manager.query(
    'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',

    [
      `student-import:${input.importId.toLowerCase()}`,
    ],
  );

  // ========================================
  // STEP 8: PREVENT TOKEN REPLAY
  // ========================================

  const historyRepository =
    manager.getRepository(
      StudentImportHistory,
    );

  const existingHistory =
    await historyRepository.findOne({
      where: {
        importId:
          input.importId.toLowerCase(),
      },

      select: {
        id: true,
        status: true,
      },
    });

  if (existingHistory) {
    throw new ConflictException(
      'This student import request has already been processed',
    );
  }

  // ========================================
  // STEP 9: CREATE PROCESSING HISTORY
  // ========================================

  const history =
    historyRepository.create({
      importId:
        input.importId.toLowerCase(),

      fileName:
        input.fileName.trim(),

      fileHash:
        input.fileHash.toLowerCase(),

      totalRows:
        input.totalRows,

      successfulRows: 0,

      duplicateRows: 0,

      failedRows: 0,

      createdStudents: 0,

      createdAdmissions: 0,

      createdEducationRecords: 0,

      createdEnrollments: 0,

      status:
        StudentImportStatus.PROCESSING,

      errorSummary: null,

      importedBy:
        actor,

      completedAt: null,
    });

  // ========================================
  // STEP 10: SAVE IMPORT HISTORY
  // ========================================

  return historyRepository.save(
    history,
  );
}

// ========================================
// COMPLETE IMPORT HISTORY
// ========================================

export async function completeStudentImportHistory(
  manager: EntityManager,

  input: CompleteStudentImportHistoryInput,
): Promise<StudentImportHistory> {
  // ========================================
  // STEP 1: REQUIRE ACTIVE TRANSACTION
  // ========================================

  assertStudentImportTransaction(
    manager,
  );

  // ========================================
  // STEP 2: VALIDATE FINAL SUMMARY
  // ========================================

  validateImportHistorySummary(
    input.summary,
  );

  const historyRepository =
    manager.getRepository(
      StudentImportHistory,
    );

  // ========================================
  // STEP 3: LOCK EXISTING HISTORY RECORD
  // ========================================

  const history =
    await historyRepository.findOne({
      where: {
        id: input.historyId,
      },

      lock: {
        mode: 'pessimistic_write',
      },
    });

  if (!history) {
    throw new BadRequestException(
      'Student import history was not found',
    );
  }

  // ========================================
  // STEP 4: VERIFY PROCESSING STATUS
  // ========================================

  if (
    history.status !==
      StudentImportStatus.PROCESSING ||

    history.completedAt !== null
  ) {
    throw new ConflictException(
      'Student import history is already finalized',
    );
  }

  // ========================================
  // STEP 5: VERIFY ORIGINAL ROW COUNT
  // ========================================

  if (
    history.totalRows !==
    input.summary.totalRows
  ) {
    throw new ConflictException(
      'Student import history row count has changed',
    );
  }

  // ========================================
  // STEP 6: SANITIZE ERROR INFORMATION
  // ========================================

  const sanitizedErrors =
    sanitizeStudentImportIssues(
      input.errors,
    );

  // ========================================
  // STEP 7: UPDATE FINAL IMPORT COUNTS
  // ========================================

  history.successfulRows =
    input.summary.successfulRows;

  history.duplicateRows =
    input.summary.duplicateRows;

  history.failedRows =
    input.summary.failedRows;

  history.createdStudents =
    input.summary.createdStudents;

  history.createdAdmissions =
    input.summary.createdAdmissions;

  history.createdEducationRecords =
    input.summary.createdEducationRecords;

  history.createdEnrollments =
    input.summary.createdEnrollments;

  // ========================================
  // STEP 8: RESOLVE FINAL STATUS
  // ========================================

  history.status =
    resolveStudentImportStatus(
      input.summary,
    );

  // ========================================
  // STEP 9: STORE SAFE ERROR SUMMARY
  // ========================================

  history.errorSummary =
    sanitizedErrors.length > 0

      ? {
          totalErrors:
            sanitizedErrors.length,

          errors:
            sanitizedErrors,
        }

      : null;

  // ========================================
  // STEP 10: SET COMPLETION TIMESTAMP
  // ========================================

  history.completedAt =
    new Date();

  // ========================================
  // STEP 11: SAVE FINAL IMPORT HISTORY
  // ========================================

  return historyRepository.save(
    history,
  );
}