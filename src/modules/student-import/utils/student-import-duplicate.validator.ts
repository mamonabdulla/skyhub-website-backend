import {
  EntityManager,
} from 'typeorm';

import {
  Student,
} from '../../student/entities/student.entity';

import {
  StudentImportRowStatus,
  ValidatedStudentImportRow,
} from '../interfaces/student-import.interface';

import {
  STUDENT_IMPORT_COLUMNS,
  STUDENT_IMPORT_ERROR_CODES,
} from './student-import.constants';

import {
  normalizeImportPhone,
  normalizeImportEmail,
} from './student-import.normalizer';

// =====================================
// DATABASE STUDENT MATCH
// =====================================

interface ExistingStudentMatch {
  id: string;

  studentId: string;

  phone: string;

  email: string | null;
}

// =====================================
// DUPLICATE CHECK RESULT
// =====================================

export interface StudentDuplicateCheckResult {
  rows: ValidatedStudentImportRow[];

  fileDuplicateRows: number;

  databaseDuplicateRows: number;

  totalDuplicateRows: number;
}

// =====================================
// ADD DUPLICATE ISSUE
// =====================================

function addDuplicateIssue(
  row: ValidatedStudentImportRow,
  field: string,
  code: string,
  message: string,
): void {
  row.errors.push({
    rowNumber: row.rowNumber,
    field,
    code,
    message,
  });

  if (
    row.status !==
    StudentImportRowStatus.INVALID
  ) {
    row.status =
      StudentImportRowStatus.DUPLICATE;
  }
}

// =====================================
// REGISTER FILE DUPLICATE KEY
// =====================================

function registerDuplicateKey(
  map: Map<string, number[]>,
  key: string | null,
  rowNumber: number,
): void {
  if (!key) {
    return;
  }

  const existing =
    map.get(key) ?? [];

  existing.push(rowNumber);

  map.set(key, existing);
}

// =====================================
// DETECT DUPLICATES INSIDE EXCEL FILE
// =====================================

export function detectFileStudentDuplicates(
  rows: ValidatedStudentImportRow[],
): Set<number> {
  const phoneMap =
    new Map<string, number[]>();

  const emailMap =
    new Map<string, number[]>();

  const duplicateRowNumbers =
    new Set<number>();

  // =====================================
  // REGISTER PHONE AND EMAIL VALUES
  // =====================================

  for (const row of rows) {
    const phone =
      normalizeImportPhone(
        row.student.phone,
      );

    const email =
      normalizeImportEmail(
        row.student.email,
      );

    registerDuplicateKey(
      phoneMap,
      phone,
      row.rowNumber,
    );

    registerDuplicateKey(
      emailMap,
      email,
      row.rowNumber,
    );
  }

  // =====================================
  // CHECK DUPLICATE PHONE AND EMAIL
  // =====================================

  for (const row of rows) {
    const phone =
      normalizeImportPhone(
        row.student.phone,
      );

    const email =
      normalizeImportEmail(
        row.student.email,
      );

    if (phone) {
      const matchingRows =
        phoneMap.get(phone) ?? [];

      if (matchingRows.length > 1) {
        duplicateRowNumbers.add(
          row.rowNumber,
        );

        addDuplicateIssue(
          row,

          STUDENT_IMPORT_COLUMNS.PHONE,

          STUDENT_IMPORT_ERROR_CODES
            .DUPLICATE_IN_FILE,

          `The same phone number appears in Excel rows: ${matchingRows.join(', ')}`,
        );
      }
    }

    if (email) {
      const matchingRows =
        emailMap.get(email) ?? [];

      if (matchingRows.length > 1) {
        duplicateRowNumbers.add(
          row.rowNumber,
        );

        addDuplicateIssue(
          row,

          STUDENT_IMPORT_COLUMNS.EMAIL,

          STUDENT_IMPORT_ERROR_CODES
            .DUPLICATE_IN_FILE,

          `The same email address appears in Excel rows: ${matchingRows.join(', ')}`,
        );
      }
    }
  }

  return duplicateRowNumbers;
}

// =====================================
// FIND MATCHING DATABASE STUDENTS
// =====================================

async function findExistingStudents(
  manager: EntityManager,
  rows: ValidatedStudentImportRow[],
): Promise<ExistingStudentMatch[]> {
  const phones = [
    ...new Set(
      rows
        .map((row) =>
          normalizeImportPhone(
            row.student.phone,
          ),
        )
        .filter(
          (value): value is string =>
            value !== null,
        ),
    ),
  ];

  const emails = [
    ...new Set(
      rows
        .map((row) =>
          normalizeImportEmail(
            row.student.email,
          ),
        )
        .filter(
          (value): value is string =>
            value !== null,
        ),
    ),
  ];

  if (
    phones.length === 0 &&
    emails.length === 0
  ) {
    return [];
  }

  const query = manager
    .getRepository(Student)
    .createQueryBuilder('student')
    .select([
      'student.id',
      'student.studentId',
      'student.phone',
      'student.email',
    ]);

  if (phones.length > 0) {
    query.where(
      'student.phone IN (:...phones)',
      {
        phones,
      },
    );
  }

  if (emails.length > 0) {
    const condition =
      'LOWER(student.email) IN (:...emails)';

    if (phones.length > 0) {
      query.orWhere(condition, {
        emails,
      });
    } else {
      query.where(condition, {
        emails,
      });
    }
  }

  const students =
    await query.getMany();

  return students.map(
    (student) => ({
      id: student.id,

      studentId: student.studentId,

      phone: student.phone,

      email: student.email,
    }),
  );
}

// =====================================
// DETECT EXISTING DATABASE DUPLICATES
// =====================================

export async function detectDatabaseStudentDuplicates(
  manager: EntityManager,
  rows: ValidatedStudentImportRow[],
): Promise<Set<number>> {
  const duplicateRowNumbers =
    new Set<number>();

  const existingStudents =
    await findExistingStudents(
      manager,
      rows,
    );

  const phoneMap =
    new Map<string, ExistingStudentMatch[]>();

  const emailMap =
    new Map<string, ExistingStudentMatch[]>();

  // =====================================
  // BUILD EXISTING STUDENT LOOKUP MAPS
  // =====================================

  for (const student of existingStudents) {
    const phone =
      normalizeImportPhone(
        student.phone,
      );

    const email =
      normalizeImportEmail(
        student.email,
      );

    if (phone) {
      const matches =
        phoneMap.get(phone) ?? [];

      matches.push(student);

      phoneMap.set(phone, matches);
    }

    if (email) {
      const matches =
        emailMap.get(email) ?? [];

      matches.push(student);

      emailMap.set(email, matches);
    }
  }

  // =====================================
  // COMPARE EXCEL ROWS WITH DATABASE
  // =====================================

  for (const row of rows) {
    const phone =
      normalizeImportPhone(
        row.student.phone,
      );

    const email =
      normalizeImportEmail(
        row.student.email,
      );

    if (phone) {
      const matches =
        phoneMap.get(phone) ?? [];

      if (matches.length > 0) {
        duplicateRowNumbers.add(
          row.rowNumber,
        );

        addDuplicateIssue(
          row,

          STUDENT_IMPORT_COLUMNS.PHONE,

          STUDENT_IMPORT_ERROR_CODES
            .DUPLICATE_PHONE,

          'A student profile with this phone number already exists',
        );
      }
    }

    if (email) {
      const matches =
        emailMap.get(email) ?? [];

      if (matches.length > 0) {
        duplicateRowNumbers.add(
          row.rowNumber,
        );

        addDuplicateIssue(
          row,

          STUDENT_IMPORT_COLUMNS.EMAIL,

          STUDENT_IMPORT_ERROR_CODES
            .DUPLICATE_EMAIL,

          'A student profile with this email address already exists',
        );
      }
    }
  }

  return duplicateRowNumbers;
}

// =====================================
// COMPLETE STUDENT DUPLICATE CHECK
// =====================================

export async function validateStudentImportDuplicates(
  manager: EntityManager,
  rows: ValidatedStudentImportRow[],
): Promise<StudentDuplicateCheckResult> {
  // Avoid changing the original
  // validation result objects.

  const checkedRows = rows.map(
    (row) => ({
      ...row,

      errors: [...row.errors],

      warnings: [...row.warnings],
    }),
  );

  // =====================================
  // FILE DUPLICATE CHECK
  // =====================================

  const fileDuplicates =
    detectFileStudentDuplicates(
      checkedRows,
    );

  // =====================================
  // DATABASE DUPLICATE CHECK
  // =====================================

  const databaseDuplicates =
    await detectDatabaseStudentDuplicates(
      manager,
      checkedRows,
    );

  // =====================================
  // FINAL DUPLICATE COUNT
  // =====================================

  const totalDuplicateRows =
    checkedRows.filter(
      (row) =>
        row.status ===
        StudentImportRowStatus.DUPLICATE,
    ).length;

  return {
    rows: checkedRows,

    fileDuplicateRows:
      fileDuplicates.size,

    databaseDuplicateRows:
      databaseDuplicates.size,

    totalDuplicateRows,
  };
}

// =====================================
// LOCK STUDENT IDENTITY FOR IMPORT
// MUST RUN INSIDE A TRANSACTION
// =====================================

export async function lockStudentImportIdentity(
  manager: EntityManager,
  phone: string,
  email: string | null,
): Promise<void> {
  if (
    !manager.queryRunner
      ?.isTransactionActive
  ) {
    throw new Error(
      'Student identity locking requires an active database transaction',
    );
  }

  const normalizedPhone =
    normalizeImportPhone(phone);

  const normalizedEmail =
    normalizeImportEmail(email);

  if (!normalizedPhone) {
    throw new Error(
      'A valid phone number is required for student identity locking',
    );
  }

  const lockKeys = [
    `student-phone:${normalizedPhone}`,
  ];

  if (normalizedEmail) {
    lockKeys.push(
      `student-email:${normalizedEmail}`,
    );
  }

  // Match the existing Admission Service
  // advisory lock convention.

  for (const key of lockKeys.sort()) {
    await manager.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [key],
    );
  }
}