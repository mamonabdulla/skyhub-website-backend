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
// REQUIRED STUDENT FIELDS
// =====================================

const REQUIRED_STUDENT_FIELDS = new Set<string>([
  STUDENT_IMPORT_COLUMNS.FULL_NAME,
  STUDENT_IMPORT_COLUMNS.PHONE,
  STUDENT_IMPORT_COLUMNS.PRESENT_ADDRESS,
]);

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
  // RUN EXISTING VALIDATORS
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
  // ERRORS AND WARNINGS
  // =====================================

  const errors: StudentImportIssue[] = [];

  const warnings: StudentImportIssue[] = [
    ...personalResult.warnings,
    ...admissionResult.warnings,
    ...educationResult.warnings,
    ...enrollmentResult.warnings,
  ];

  // =====================================
  // ADD REQUIRED FIELD ERROR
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
  // ADD NON-BLOCKING WARNING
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
  // HANDLE PERSONAL DATA VALIDATION
  // =====================================

  for (const issue of personalResult.errors) {
    const isRequiredField =
      REQUIRED_STUDENT_FIELDS.has(issue.field);

    const isSecurityError =
      issue.code ===
        STUDENT_IMPORT_ERROR_CODES.UNSUPPORTED_FORMULA ||
      issue.message.includes(
        'Merged cells are not allowed',
      );

    if (isRequiredField || isSecurityError) {
      errors.push(issue);

      continue;
    }

    // Optional personal data must not
    // prevent the student from being imported.

    warnings.push({
      ...issue,

      message:
        `${issue.message}. Optional field could not be imported normally.`,
    });
  }

  // =====================================
  // CONVERT OPTIONAL DATA ERRORS
  // INTO NON-BLOCKING WARNINGS
  // =====================================

  for (const issue of admissionResult.errors) {
    warnings.push({
      ...issue,

      message:
        `${issue.message}. Admission data skipped.`,
    });
  }

  for (const issue of educationResult.errors) {
    warnings.push({
      ...issue,

      message:
        `${issue.message}. Education data skipped.`,
    });
  }

  for (const issue of enrollmentResult.errors) {
    warnings.push({
      ...issue,

      message:
        `${issue.message}. Enrollment data skipped.`,
    });
  }

  // =====================================
  // NORMALIZED STUDENT DATA
  // =====================================

  const student = {
    ...personalResult.student,
  };

  // =====================================
  // REQUIRE STUDENT FULL NAME
  // =====================================

  if (
    !student.fullName.trim() &&
    !errors.some(
      (issue) =>
        issue.field ===
        STUDENT_IMPORT_COLUMNS.FULL_NAME,
    )
  ) {
    addError(
      STUDENT_IMPORT_COLUMNS.FULL_NAME,

      STUDENT_IMPORT_ERROR_CODES.REQUIRED_FIELD,

      'Full name is required',
    );
  }

  // =====================================
  // REQUIRE STUDENT PHONE
  // =====================================

  if (
    !student.phone.trim() &&
    !errors.some(
      (issue) =>
        issue.field ===
        STUDENT_IMPORT_COLUMNS.PHONE,
    )
  ) {
    addError(
      STUDENT_IMPORT_COLUMNS.PHONE,

      STUDENT_IMPORT_ERROR_CODES.REQUIRED_FIELD,

      'Phone number is required',
    );
  }

  // =====================================
  // REQUIRE PRESENT ADDRESS
  // =====================================

  if (
    !student.presentAddress?.trim() &&
    !errors.some(
      (issue) =>
        issue.field ===
        STUDENT_IMPORT_COLUMNS.PRESENT_ADDRESS,
    )
  ) {
    addError(
      STUDENT_IMPORT_COLUMNS.PRESENT_ADDRESS,

      STUDENT_IMPORT_ERROR_CODES.REQUIRED_FIELD,

      'Present address is required',
    );
  }

  // =====================================
  // KEEP ONLY VALID OPTIONAL DATA
  // =====================================

  let admission =
    admissionResult.errors.length === 0
      ? admissionResult.admission
      : null;

  let educations =
    educationResult.errors.length === 0
      ? [...educationResult.educations]
      : [];

  let enrollments =
    enrollmentResult.errors.length === 0
      ? [...enrollmentResult.enrollments]
      : [];

  // =====================================
  // INACTIVE STUDENT ENROLLMENTS
  // =====================================

  if (!student.isActive) {
    enrollments = enrollments.filter(
      (enrollment) => {
        const isCurrent =
          CURRENT_ENROLLMENT_STATUSES.includes(
            enrollment.status,
          );

        if (isCurrent) {
          addWarning(
            STUDENT_IMPORT_COLUMNS.STUDENT_STATUS,

            'INACTIVE_STUDENT_ENROLLMENT',

            'Current enrollment skipped because the student is inactive',
          );

          return false;
        }

        return true;
      },
    );
  }

  // =====================================
  // VALIDATE OPTIONAL ENROLLMENT DATES
  // =====================================

  enrollments = enrollments.filter(
    (enrollment) => {
      const enrollmentField =
        `Enrollment (${enrollment.courseCode} / ${enrollment.batchCode})`;

      if (
        student.dateOfBirth &&
        enrollment.enrolledOn <
          student.dateOfBirth
      ) {
        addWarning(
          enrollmentField,

          STUDENT_IMPORT_ERROR_CODES.INVALID_DATE,

          'Enrollment skipped because its date precedes the student date of birth',
        );

        return false;
      }

      return true;
    },
  );

  // =====================================
  // VALIDATE OPTIONAL ADMISSION DATA
  // =====================================

  if (admission) {
    const isApprovedOrEnrolled =
      admission.status ===
        AdmissionStatus.APPROVED ||
      admission.status ===
        AdmissionStatus.ENROLLED;

    if (!isApprovedOrEnrolled) {
      addWarning(
        ADMISSION_IMPORT_COLUMNS.STATUS,

        STUDENT_IMPORT_ERROR_CODES.INVALID_ADMISSION_STATUS,

        'Unsupported admission status. Admission data skipped.',
      );

      admission = null;
    }
  }

  // =====================================
  // ENROLLED ADMISSION WITHOUT COURSE
  // =====================================

  if (
    admission &&
    admission.status ===
      AdmissionStatus.ENROLLED &&
    enrollments.length === 0
  ) {
    addWarning(
      ADMISSION_IMPORT_COLUMNS.STATUS,

      STUDENT_IMPORT_ERROR_CODES.INVALID_ADMISSION_STATUS,

      'Admission skipped because no valid enrollment information is available',
    );

    admission = null;
  }

  // =====================================
  // CHECK OPTIONAL ADMISSION DATES
  // =====================================

  if (
    admission &&
    student.dateOfBirth
  ) {
    const invalidSubmittedDate =
      admission.submittedAt &&
      admission.submittedAt <
        student.dateOfBirth;

    const invalidApprovedDate =
      admission.approvedAt &&
      admission.approvedAt <
        student.dateOfBirth;

    if (
      invalidSubmittedDate ||
      invalidApprovedDate
    ) {
      addWarning(
        ADMISSION_IMPORT_COLUMNS.SUBMITTED_DATE,

        STUDENT_IMPORT_ERROR_CODES.INVALID_DATE,

        'Admission skipped because its historical dates are invalid',
      );

      admission = null;
    }
  }

  // =====================================
  // APPROVED ADMISSION WITH ENROLLMENT
  // =====================================

  if (
    admission &&
    admission.status ===
      AdmissionStatus.APPROVED &&
    enrollments.length > 0
  ) {
    addWarning(
      ADMISSION_IMPORT_COLUMNS.STATUS,

      'APPROVED_WITH_ENROLLMENT',

      'Admission is approved and course enrollment information is present. Verify the historical admission status.',
    );
  }

  // =====================================
  // CHECK ENROLLMENT RELATIONSHIP
  // =====================================

  for (const enrollment of enrollments) {
    if (
      admission?.approvedAt &&
      enrollment.enrolledOn <
        admission.approvedAt
    ) {
      addWarning(
        `Enrollment (${enrollment.courseCode} / ${enrollment.batchCode})`,

        'ENROLLMENT_BEFORE_ADMISSION_APPROVAL',

        'Enrollment date precedes admission approval. Verify the historical dates.',
      );
    }
  }

  // =====================================
  // VALIDATE OPTIONAL EDUCATION DATA
  // =====================================

  if (student.dateOfBirth) {
    const birthYear = Number(
      student.dateOfBirth.slice(0, 4),
    );

    educations = educations.filter(
      (education) => {
        if (
          education.passingYear &&
          Number(education.passingYear) <
            birthYear
        ) {
          addWarning(
            `Education (${education.qualification})`,

            STUDENT_IMPORT_ERROR_CODES.INVALID_DATE,

            'Education record skipped because its passing year is invalid',
          );

          return false;
        }

        return true;
      },
    );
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