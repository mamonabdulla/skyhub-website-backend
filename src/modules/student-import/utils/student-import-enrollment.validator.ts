import {
  EnrollmentStatus,
} from '../../course/entities/course-enrollment.entity';

import {
  RawStudentImportRow,
} from './student-import.parser';

import {
  STUDENT_IMPORT_CONFIG,
  STUDENT_IMPORT_ERROR_CODES,
  getEnrollmentImportColumns,
} from './student-import.constants';

import {
  ImportEnrollmentData,
  StudentImportIssue,
} from '../interfaces/student-import.interface';

import {
  isEmptyImportValue,
  normalizeImportText,
  normalizeImportCourseCode,
  normalizeImportBatchCode,
  normalizeImportEnum,
  normalizeImportDate,
  normalizeImportAmount,
  exceedsImportMaxLength,
  isAllowedImportEnum,
  hasImportData,
  getImportToday,
} from './student-import.normalizer';

// =====================================
// ENROLLMENT VALIDATION RESULT
// =====================================

export interface EnrollmentImportValidationResult {
  enrollments: ImportEnrollmentData[];

  errors: StudentImportIssue[];

  warnings: StudentImportIssue[];
}

// =====================================
// CURRENT ENROLLMENT STATUSES
// =====================================

const CURRENT_ENROLLMENT_STATUSES: EnrollmentStatus[] = [
  EnrollmentStatus.PENDING,
  EnrollmentStatus.ACTIVE,
  EnrollmentStatus.ON_HOLD,
];

// =====================================
// VALIDATE STUDENT ENROLLMENT RECORDS
// =====================================

export function validateStudentEnrollmentData(
  row: RawStudentImportRow,
): EnrollmentImportValidationResult {
  const enrollments: ImportEnrollmentData[] = [];

  const errors: StudentImportIssue[] = [];

  const warnings: StudentImportIssue[] = [];

  const enrollmentKeys = new Set<string>();

  const currentCourseCodes = new Set<string>();

  const today = getImportToday();

  // =====================================
  // ADD VALIDATION ERROR
  // =====================================

  const addError = (
    field: string,
    code: string,
    message: string,
  ): void => {
    errors.push({
      rowNumber: row.rowNumber,
      field,
      code,
      message,
    });
  };

  // =====================================
  // VALIDATE DATE FIELD
  // =====================================

  const validateDateField = (
    field: string,
    required = false,
  ): string | null => {
    const raw = row.values[field];

    if (isEmptyImportValue(raw)) {
      if (required) {
        addError(
          field,
          STUDENT_IMPORT_ERROR_CODES.REQUIRED_FIELD,
          `${field} is required`,
        );
      }

      return null;
    }

    const normalized =
      normalizeImportDate(raw);

    if (!normalized) {
      addError(
        field,
        STUDENT_IMPORT_ERROR_CODES.INVALID_DATE,
        `${field} must be a valid YYYY-MM-DD date`,
      );

      return null;
    }

    if (normalized > today) {
      addError(
        field,
        STUDENT_IMPORT_ERROR_CODES.INVALID_DATE,
        `${field} cannot be in the future`,
      );

      return null;
    }

    return normalized;
  };

  // =====================================
  // PROCESS MULTIPLE ENROLLMENT RECORDS
  // =====================================

  for (
    let index = 1;
    index <=
      STUDENT_IMPORT_CONFIG.MAX_ENROLLMENT_RECORDS;
    index++
  ) {
    const columns =
      getEnrollmentImportColumns(index);

    const enrollmentValues =
      Object.values(columns).map(
        (field) => row.values[field],
      );

    // Skip completely empty enrollment groups.

    if (!hasImportData(enrollmentValues)) {
      continue;
    }

    const previousErrorCount =
      errors.length;

    // =====================================
    // COURSE CODE
    // =====================================

    const rawCourseCode =
      row.values[columns.COURSE_CODE];

    let courseCode: string | null = null;

    if (isEmptyImportValue(rawCourseCode)) {
      addError(
        columns.COURSE_CODE,
        STUDENT_IMPORT_ERROR_CODES.REQUIRED_FIELD,
        'Course code is required',
      );
    } else if (
      typeof rawCourseCode !== 'string'
    ) {
      addError(
        columns.COURSE_CODE,
        STUDENT_IMPORT_ERROR_CODES.INVALID_VALUE,
        'Course code must be entered as text',
      );
    } else {
      courseCode =
        normalizeImportCourseCode(rawCourseCode);

      if (
        !courseCode ||
        courseCode.includes('\u0000')
      ) {
        addError(
          columns.COURSE_CODE,
          STUDENT_IMPORT_ERROR_CODES.INVALID_VALUE,
          'Invalid course code',
        );
      } else if (
        exceedsImportMaxLength(courseCode, 40)
      ) {
        addError(
          columns.COURSE_CODE,
          STUDENT_IMPORT_ERROR_CODES.MAX_LENGTH_EXCEEDED,
          'Course code cannot exceed 40 characters',
        );
      }
    }

    // =====================================
    // BATCH CODE
    // =====================================

    const rawBatchCode =
      row.values[columns.BATCH_CODE];

    let batchCode: string | null = null;

    if (isEmptyImportValue(rawBatchCode)) {
      addError(
        columns.BATCH_CODE,
        STUDENT_IMPORT_ERROR_CODES.REQUIRED_FIELD,
        'Batch code is required',
      );
    } else if (
      typeof rawBatchCode !== 'string'
    ) {
      addError(
        columns.BATCH_CODE,
        STUDENT_IMPORT_ERROR_CODES.INVALID_VALUE,
        'Batch code must be entered as text',
      );
    } else {
      batchCode =
        normalizeImportBatchCode(rawBatchCode);

      if (
        !batchCode ||
        batchCode.includes('\u0000')
      ) {
        addError(
          columns.BATCH_CODE,
          STUDENT_IMPORT_ERROR_CODES.INVALID_VALUE,
          'Invalid batch code',
        );
      } else if (
        exceedsImportMaxLength(batchCode, 60)
      ) {
        addError(
          columns.BATCH_CODE,
          STUDENT_IMPORT_ERROR_CODES.MAX_LENGTH_EXCEEDED,
          'Batch code cannot exceed 60 characters',
        );
      }
    }

    // =====================================
    // ENROLLMENT STATUS
    // =====================================

    const rawStatus =
      row.values[columns.STATUS];

    const normalizedStatus =
      normalizeImportEnum(rawStatus);

    let status: EnrollmentStatus | null = null;

    if (isEmptyImportValue(rawStatus)) {
      addError(
        columns.STATUS,
        STUDENT_IMPORT_ERROR_CODES.REQUIRED_FIELD,
        'Enrollment status is required',
      );
    } else if (
      !isAllowedImportEnum(
        normalizedStatus,
        Object.values(EnrollmentStatus),
      )
    ) {
      addError(
        columns.STATUS,
        STUDENT_IMPORT_ERROR_CODES.INVALID_STATUS,
        'Invalid enrollment status',
      );
    } else {
      status = normalizedStatus;
    }

    // =====================================
    // TRANSFERRED ENROLLMENT RESTRICTION
    // =====================================

    if (
      status === EnrollmentStatus.TRANSFERRED
    ) {
      addError(
        columns.STATUS,
        STUDENT_IMPORT_ERROR_CODES.INVALID_STATUS,
        'Transferred enrollments require manual review',
      );
    }

    // =====================================
    // HISTORICAL COURSE FEE
    // =====================================

    const rawFee =
      row.values[columns.COURSE_FEE];

    let feeAtEnrollment: string | null = null;

    if (isEmptyImportValue(rawFee)) {
      addError(
        columns.COURSE_FEE,
        STUDENT_IMPORT_ERROR_CODES.REQUIRED_FIELD,
        'Course fee is required',
      );
    } else {
      const normalizedFee =
        normalizeImportAmount(rawFee);

      if (normalizedFee === null) {
        addError(
          columns.COURSE_FEE,
          STUDENT_IMPORT_ERROR_CODES.INVALID_AMOUNT,
          'Course fee must be a valid non-negative amount with a maximum of two decimal places',
        );
      } else {
        feeAtEnrollment = normalizedFee;
      }
    }

    // =====================================
    // ENROLLMENT DATE
    // =====================================

    const enrolledOn =
      validateDateField(
        columns.ENROLLMENT_DATE,
        true,
      );

    // =====================================
    // COURSE COMPLETION DATE
    // =====================================

    const completedOn =
      validateDateField(
        columns.COMPLETION_DATE,
        status === EnrollmentStatus.COMPLETED,
      );

    // =====================================
    // COMPLETION DATE STATUS VALIDATION
    // =====================================

    if (
      status !== null &&
      status !== EnrollmentStatus.COMPLETED &&
      completedOn !== null
    ) {
      addError(
        columns.COMPLETION_DATE,
        STUDENT_IMPORT_ERROR_CODES.INVALID_COMPLETION_DATE,
        'Completion date is only allowed for completed enrollments',
      );
    }

    // =====================================
    // ENROLLMENT AND COMPLETION DATE ORDER
    // =====================================

    if (
      enrolledOn &&
      completedOn &&
      completedOn < enrolledOn
    ) {
      addError(
        columns.COMPLETION_DATE,
        STUDENT_IMPORT_ERROR_CODES.INVALID_COMPLETION_DATE,
        'Completion date cannot precede enrollment date',
      );
    }

    // =====================================
    // ENROLLMENT NOTES
    // =====================================

    const rawNotes =
      row.values[columns.NOTES];

    let notes: string | null = null;

    if (!isEmptyImportValue(rawNotes)) {
      if (typeof rawNotes !== 'string') {
        addError(
          columns.NOTES,
          STUDENT_IMPORT_ERROR_CODES.INVALID_VALUE,
          'Enrollment notes must be entered as text',
        );
      } else {
        const normalizedNotes =
          normalizeImportText(rawNotes);

        if (
          !normalizedNotes ||
          normalizedNotes.includes('\u0000')
        ) {
          addError(
            columns.NOTES,
            STUDENT_IMPORT_ERROR_CODES.INVALID_VALUE,
            'Enrollment notes contain invalid characters',
          );
        } else if (
          exceedsImportMaxLength(
            normalizedNotes,
            2000,
          )
        ) {
          addError(
            columns.NOTES,
            STUDENT_IMPORT_ERROR_CODES.MAX_LENGTH_EXCEEDED,
            'Enrollment notes cannot exceed 2000 characters',
          );
        } else {
          notes = normalizedNotes;
        }
      }
    }

    // =====================================
    // SKIP INVALID ENROLLMENT RECORD
    // =====================================

    if (
      errors.length > previousErrorCount ||
      courseCode === null ||
      batchCode === null ||
      status === null ||
      feeAtEnrollment === null ||
      enrolledOn === null
    ) {
      continue;
    }

    // =====================================
    // DUPLICATE ENROLLMENT DETECTION
    // =====================================

    const enrollmentKey = JSON.stringify([
      courseCode,
      batchCode,
      enrolledOn,
    ]);

    if (
      enrollmentKeys.has(enrollmentKey)
    ) {
      addError(
        columns.COURSE_CODE,
        STUDENT_IMPORT_ERROR_CODES.DUPLICATE_ENROLLMENT,
        'The same course, batch and enrollment date appear more than once in this student row',
      );

      continue;
    }

    // =====================================
    // DUPLICATE CURRENT COURSE ENROLLMENT
    // =====================================

    const isCurrentEnrollment =
      CURRENT_ENROLLMENT_STATUSES.includes(
        status,
      );

    if (
      isCurrentEnrollment &&
      currentCourseCodes.has(courseCode)
    ) {
      addError(
        columns.COURSE_CODE,
        STUDENT_IMPORT_ERROR_CODES.DUPLICATE_ENROLLMENT,
        'A student cannot have multiple current enrollments in the same course',
      );

      continue;
    }

    enrollmentKeys.add(enrollmentKey);

    if (isCurrentEnrollment) {
      currentCourseCodes.add(courseCode);
    }

    // =====================================
    // NORMALIZED ENROLLMENT RECORD
    // =====================================

    const enrollment: ImportEnrollmentData = {
      courseCode,

      batchCode,

      status,

      feeAtEnrollment,

      enrolledOn,

      completedOn,

      notes,
    };

    enrollments.push(enrollment);
  }

  // =====================================
  // RETURN VALIDATION RESULT
  // =====================================

  return {
    enrollments,
    errors,
    warnings,
  };
}