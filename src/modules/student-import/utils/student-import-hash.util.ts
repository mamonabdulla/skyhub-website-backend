import { createHash } from 'node:crypto';

import {
  ValidatedStudentImportRow,
  StudentImportPreviewSummary,
} from '../interfaces/student-import.interface';

import {
  ResolvedImportEnrollment,
} from './student-import-course.validator';

import {
  STUDENT_IMPORT_CONFIG,
} from './student-import.constants';

// =====================================
// CANONICAL JSON VALUE
// =====================================

type CanonicalValue =
  | string
  | number
  | boolean
  | null
  | CanonicalValue[]
  | { [key: string]: CanonicalValue };

// =====================================
// NORMALIZE OBJECT FOR STABLE HASHING
// =====================================

function canonicalize(
  value: unknown,
): CanonicalValue {
  if (value === null || value === undefined) {
    return null;
  }

  if (
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(
        'Invalid numeric value in import validation data',
      );
    }

    return value;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map(
      (item) => canonicalize(item),
    );
  }

  if (typeof value === 'object') {
    const input =
      value as Record<string, unknown>;

    const output: Record<
      string,
      CanonicalValue
    > = Object.create(null);

    for (
      const key of Object.keys(input).sort()
    ) {
      output[key] =
        canonicalize(input[key]);
    }

    return output;
  }

  throw new Error(
    'Unsupported value in import validation data',
  );
}

// =====================================
// GENERATE SHA-256 HASH
// =====================================

function hashCanonicalValue(
  value: unknown,
): string {
  const normalized =
    canonicalize(value);

  const serialized =
    JSON.stringify(normalized);

  return createHash('sha256')
    .update(serialized, 'utf8')
    .digest('hex');
}

// =====================================
// NORMALIZE VALIDATION ISSUES
// =====================================

function normalizeIssues(
  issues: ValidatedStudentImportRow['errors'],
) {
  return issues
    .map((issue) => ({
      rowNumber: issue.rowNumber,

      field: issue.field,

      code: issue.code,

      message: issue.message,
    }))
    .sort((first, second) => {
      const firstKey = JSON.stringify([
        first.rowNumber,
        first.field,
        first.code,
        first.message,
      ]);

      const secondKey = JSON.stringify([
        second.rowNumber,
        second.field,
        second.code,
        second.message,
      ]);

      return firstKey < secondKey
        ? -1
        : firstKey > secondKey
          ? 1
          : 0;
    });
}

// =====================================
// NORMALIZE RESOLVED ENROLLMENTS
// =====================================

function normalizeResolvedEnrollments(
  enrollments: ResolvedImportEnrollment[],
) {
  return enrollments.map(
    ({ data, course, batch }) => ({
      enrollment: {
        courseCode: data.courseCode,

        batchCode: data.batchCode,

        status: data.status,

        feeAtEnrollment:
          data.feeAtEnrollment,

        enrolledOn: data.enrolledOn,

        completedOn: data.completedOn,

        notes: data.notes,
      },

      course: {
        id: course.id,

        code: course.code,

        status: course.status,

        standardFee: course.standardFee,
      },

      batch: {
        id: batch.id,

        courseId: batch.course.id,

        batchCode: batch.batchCode,

        status: batch.status,

        capacity: batch.capacity,

        startDate: batch.startDate,

        endDate: batch.endDate,
      },
    }),
  );
}

// =====================================
// GENERATE COMPLETE VALIDATION HASH
// =====================================

export function generateStudentImportValidationHash(
  rows: ValidatedStudentImportRow[],

  summary: StudentImportPreviewSummary,

  resolvedEnrollments: Map<
    number,
    ResolvedImportEnrollment[]
  >,
): string {
  // Preserve Excel row order without
  // changing the original array.

  const sortedRows = [...rows].sort(
    (first, second) =>
      first.rowNumber - second.rowNumber,
  );

  // =====================================
  // BUILD NORMALIZED VALIDATION DATA
  // =====================================

  const normalizedRows =
    sortedRows.map((row) => {
      const resolved =
        resolvedEnrollments.get(
          row.rowNumber,
        ) ?? [];

      return {
        rowNumber: row.rowNumber,

        status: row.status,

        student: row.student,

        admission: row.admission,

        educations: row.educations,

        enrollments: row.enrollments,

        errors: normalizeIssues(
          row.errors,
        ),

        warnings: normalizeIssues(
          row.warnings,
        ),

        resolvedEnrollments:
          normalizeResolvedEnrollments(
            resolved,
          ),
      };
    });

  // =====================================
  // BUILD HASH PAYLOAD
  // =====================================

  const validationPayload = {
    templateVersion:
      STUDENT_IMPORT_CONFIG.TEMPLATE_VERSION,

    purpose:
      'STUDENT_IMPORT_VALIDATION',

    summary: {
      totalRows: summary.totalRows,

      validRows: summary.validRows,

      duplicateRows:
        summary.duplicateRows,

      invalidRows:
        summary.invalidRows,

      expectedStudents:
        summary.expectedStudents,

      expectedAdmissions:
        summary.expectedAdmissions,

      expectedEducationRecords:
        summary.expectedEducationRecords,

      expectedEnrollments:
        summary.expectedEnrollments,
    },

    rows: normalizedRows,
  };

  // =====================================
  // RETURN FINAL VALIDATION HASH
  // =====================================

  return hashCanonicalValue(
    validationPayload,
  );
}

// =====================================
// GENERATE ORIGINAL EXCEL FILE HASH
// =====================================

export function generateStudentImportFileHash(
  buffer: Buffer,
): string {
  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0
  ) {
    throw new Error(
      'A valid Excel file buffer is required',
    );
  }

  return createHash('sha256')
    .update(buffer)
    .digest('hex');
}