import {
  AdmissionStatus,
} from '../../admission/entities/admission-application.entity';

import {
  EnrollmentStatus,
} from '../../course/entities/course-enrollment.entity';

import {
  RawStudentImportRow,
  ParsedStudentImportWorkbook,
} from './student-import.parser';

import {
  ADMISSION_IMPORT_COLUMNS,
  STUDENT_IMPORT_COLUMNS,
  STUDENT_IMPORT_ERROR_CODES,
} from './student-import.constants';

import {
  StudentImportIssue,
  StudentImportRowStatus,
  ValidatedStudentImportRow,
  StudentImportPreviewSummary,
} from '../interfaces/student-import.interface';

import {
  validateStudentPersonalData,
} from './student-import.validator';

import {
  validateStudentAdmissionData,
} from './student-import-admission.validator';

import {
  validateStudentEducationData,
} from './student-import-education.validator';

import {
  validateStudentEnrollmentData,
} from './student-import-enrollment.validator';

// =====================================
// CURRENT ENROLLMENT STATUSES
// =====================================

const CURRENT_ENROLLMENT_STATUSES: EnrollmentStatus[] = [
  EnrollmentStatus.PENDING,
  EnrollmentStatus.ACTIVE,
  EnrollmentStatus.ON_HOLD,
];

// =====================================
// VALIDATE SINGLE STUDENT ROW
// =====================================

export function validateStudentImportRow(
  row: RawStudentImportRow,
): ValidatedStudentImportRow {
  // =====================================
  // RUN ALL INDIVIDUAL VALIDATORS
  // =====================================

  const personalResult =
    validateStudentPersonalData(row);

  const admissionResult =
    validateStudentAdmissionData(row);

  const educationResult =
    validateStudentEducationData(row);

  const enrollmentResult =
    validateStudentEnrollmentData(row);

  // =====================================
  // COMBINE VALIDATION ISSUES
  // =====================================

  const errors: StudentImportIssue[] = [
    ...personalResult.errors,
    ...admissionResult.errors,
    ...educationResult.errors,
    ...enrollmentResult.errors,
  ];

  const warnings: StudentImportIssue[] = [
    ...personalResult.warnings,
    ...admissionResult.warnings,
    ...educationResult.warnings,
    ...enrollmentResult.warnings,
  ];

  // =====================================
  // NORMALIZED ROW DATA
  // =====================================

  const student =
    personalResult.student;

  const admission =
    admissionResult.admission;

  const educations =
    educationResult.educations;

  const enrollments =
    enrollmentResult.enrollments;

  // =====================================
  // ADD RELATIONSHIP VALIDATION ERROR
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
  // ADD RELATIONSHIP VALIDATION WARNING
  // =====================================

  const addWarning = (
    field: string,
    code: string,
    message: string,
  ): void => {
    warnings.push({
      rowNumber: row.rowNumber,
      field,
      code,
      message,
    });
  };

  // =====================================
  // CHECK CURRENT ENROLLMENT
  // =====================================

  const hasCurrentEnrollment =
    enrollments.some(
      (enrollment) =>
        CURRENT_ENROLLMENT_STATUSES.includes(
          enrollment.status,
        ),
    );

  // =====================================
  // INACTIVE STUDENT VALIDATION
  // =====================================

  if (
    !student.isActive &&
    hasCurrentEnrollment
  ) {
    addError(
      STUDENT_IMPORT_COLUMNS.STUDENT_STATUS,
      'INACTIVE_STUDENT_ENROLLMENT',
      'An inactive student cannot have a current course enrollment',
    );
  }

  // =====================================
  // ADMISSION RELATIONSHIP VALIDATION
  // =====================================

  if (admission) {
    const hasEnrollment =
      enrollments.length > 0;

    const isApprovedOrEnrolled =
      admission.status ===
        AdmissionStatus.APPROVED ||
      admission.status ===
        AdmissionStatus.ENROLLED;

    // ENROLLED status requires
    // actual enrollment information.

    if (
      admission.status ===
        AdmissionStatus.ENROLLED &&
      !hasEnrollment
    ) {
      addError(
        ADMISSION_IMPORT_COLUMNS.STATUS,
        STUDENT_IMPORT_ERROR_CODES.INVALID_ADMISSION_STATUS,
        'An enrolled admission must include at least one valid course enrollment',
      );
    }

    // Do not link unapproved or rejected
    // admission records to an imported student.

    if (!isApprovedOrEnrolled) {
      addError(
        ADMISSION_IMPORT_COLUMNS.STATUS,
        STUDENT_IMPORT_ERROR_CODES.INVALID_ADMISSION_STATUS,
        'Student import supports linked admissions with APPROVED or ENROLLED status only',
      );
    }

    // Preserve historical admission status.
    // Do not automatically change APPROVED
    // into ENROLLED.

    if (
      admission.status ===
        AdmissionStatus.APPROVED &&
      hasEnrollment
    ) {
      addWarning(
        ADMISSION_IMPORT_COLUMNS.STATUS,
        'APPROVED_WITH_ENROLLMENT',
        'Admission is approved and course enrollment information is present. Verify the historical admission status.',
      );
    }

    // =====================================
    // CHECK HISTORICAL ADMISSION DATES
    // =====================================

    if (
      student.dateOfBirth &&
      admission.submittedAt &&
      admission.submittedAt <
        student.dateOfBirth
    ) {
      addError(
        ADMISSION_IMPORT_COLUMNS.SUBMITTED_DATE,
        STUDENT_IMPORT_ERROR_CODES.INVALID_DATE,
        'Admission submission date cannot precede date of birth',
      );
    }

    if (
      student.dateOfBirth &&
      admission.approvedAt &&
      admission.approvedAt <
        student.dateOfBirth
    ) {
      addError(
        ADMISSION_IMPORT_COLUMNS.APPROVAL_DATE,
        STUDENT_IMPORT_ERROR_CODES.INVALID_DATE,
        'Admission approval date cannot precede date of birth',
      );
    }
  }

  // =====================================
  // ENROLLMENT RELATIONSHIP VALIDATION
  // =====================================

  for (const enrollment of enrollments) {
    const enrollmentField =
      `Enrollment (${enrollment.courseCode} / ${enrollment.batchCode})`;

    // Enrollment cannot precede
    // the student's date of birth.

    if (
      student.dateOfBirth &&
      enrollment.enrolledOn <
        student.dateOfBirth
    ) {
      addError(
        enrollmentField,
        STUDENT_IMPORT_ERROR_CODES.INVALID_DATE,
        'Enrollment date cannot precede date of birth',
      );
    }

    // Historical admission may represent
    // a different course or admission period.
    // Therefore, warn instead of rejecting.

    if (
      admission?.approvedAt &&
      enrollment.enrolledOn <
        admission.approvedAt
    ) {
      addWarning(
        enrollmentField,
        'ENROLLMENT_BEFORE_ADMISSION_APPROVAL',
        'Enrollment date precedes the recorded admission approval date. Verify the historical dates.',
      );
    }
  }

  // =====================================
  // EDUCATION RELATIONSHIP VALIDATION
  // =====================================

  if (student.dateOfBirth) {
    const birthYear = Number(
      student.dateOfBirth.slice(0, 4),
    );

    for (const education of educations) {
      if (
        education.passingYear &&
        Number(education.passingYear) <
          birthYear
      ) {
        addError(
          `Education (${education.qualification})`,
          STUDENT_IMPORT_ERROR_CODES.INVALID_DATE,
          'Passing year cannot precede the student birth year',
        );
      }
    }
  }

  // =====================================
  // DETERMINE FINAL ROW STATUS
  // =====================================

  const status =
    errors.length > 0
      ? StudentImportRowStatus.INVALID
      : StudentImportRowStatus.VALID;

  // =====================================
  // RETURN VALIDATED STUDENT ROW
  // =====================================

  return {
    rowNumber: row.rowNumber,

    student,

    admission,

    educations,

    enrollments,

    status,

    errors,

    warnings,
  };
}

// =====================================
// VALIDATE ALL WORKBOOK ROWS
// =====================================

export function validateStudentImportRows(
  workbook: ParsedStudentImportWorkbook,
): ValidatedStudentImportRow[] {
  return workbook.rows.map(
    (row) =>
      validateStudentImportRow(row),
  );
}

// =====================================
// BUILD IMPORT PREVIEW SUMMARY
// =====================================

export function buildStudentImportPreviewSummary(
  rows: ValidatedStudentImportRow[],
): StudentImportPreviewSummary {
  const validRows = rows.filter(
    (row) =>
      row.status ===
      StudentImportRowStatus.VALID,
  );

  const duplicateRows = rows.filter(
    (row) =>
      row.status ===
      StudentImportRowStatus.DUPLICATE,
  );

  const invalidRows = rows.filter(
    (row) =>
      row.status ===
      StudentImportRowStatus.INVALID,
  );

  // =====================================
  // EXPECTED DATABASE RECORDS
  // =====================================

  const expectedStudents =
    validRows.length;

  const expectedAdmissions =
    validRows.filter(
      (row) => row.admission !== null,
    ).length;

  const expectedEducationRecords =
    validRows.reduce(
      (total, row) =>
        total + row.educations.length,
      0,
    );

  const expectedEnrollments =
    validRows.reduce(
      (total, row) =>
        total + row.enrollments.length,
      0,
    );

  // =====================================
  // RETURN PREVIEW SUMMARY
  // =====================================

  return {
    totalRows: rows.length,

    validRows: validRows.length,

    duplicateRows: duplicateRows.length,

    invalidRows: invalidRows.length,

    expectedStudents,

    expectedAdmissions,

    expectedEducationRecords,

    expectedEnrollments,
  };
}