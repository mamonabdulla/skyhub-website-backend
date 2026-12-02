import {
  AdmissionChannel,
  AdmissionStatus,
} from '../../admission/entities/admission-application.entity';

import {
  RawStudentImportRow,
} from './student-import.parser';

import {
  ADMISSION_IMPORT_COLUMNS,
  STUDENT_IMPORT_ERROR_CODES,
} from './student-import.constants';

import {
  ImportAdmissionData,
  StudentImportIssue,
} from '../interfaces/student-import.interface';

import {
  isEmptyImportValue,
  normalizeImportText,
  normalizeImportEnum,
  normalizeImportDate,
  isAllowedImportEnum,
  exceedsImportMaxLength,
  hasImportData,
  getImportToday,
} from './student-import.normalizer';

// =====================================
// ADMISSION VALIDATION RESULT
// =====================================

export interface AdmissionImportValidationResult {
  admission: ImportAdmissionData | null;

  errors: StudentImportIssue[];

  warnings: StudentImportIssue[];
}

// =====================================
// VALIDATE ADMISSION INFORMATION
// =====================================

export function validateStudentAdmissionData(
  row: RawStudentImportRow,
): AdmissionImportValidationResult {
  const errors: StudentImportIssue[] = [];

  const warnings: StudentImportIssue[] = [];

  const columns = ADMISSION_IMPORT_COLUMNS;

  // =====================================
  // CHECK WHETHER ADMISSION DATA EXISTS
  // =====================================

  const admissionValues =
    Object.values(columns).map(
      (field) => row.values[field],
    );

  if (!hasImportData(admissionValues)) {
    return {
      admission: null,
      errors,
      warnings,
    };
  }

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
  // ADD VALIDATION WARNING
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
  // VALIDATE OPTIONAL TEXT FIELD
  // =====================================

  const validateTextField = (
    field: string,
    maxLength: number,
  ): string | null => {
    const raw = row.values[field];

    if (isEmptyImportValue(raw)) {
      return null;
    }

    if (typeof raw !== 'string') {
      addError(
        field,
        STUDENT_IMPORT_ERROR_CODES.INVALID_VALUE,
        `${field} must be entered as text`,
      );

      return null;
    }

    const normalized =
      normalizeImportText(raw);

    if (
      !normalized ||
      normalized.includes('\u0000')
    ) {
      addError(
        field,
        STUDENT_IMPORT_ERROR_CODES.INVALID_VALUE,
        `${field} contains an invalid value`,
      );

      return null;
    }

    if (
      exceedsImportMaxLength(
        normalized,
        maxLength,
      )
    ) {
      addError(
        field,
        STUDENT_IMPORT_ERROR_CODES.MAX_LENGTH_EXCEEDED,
        `${field} cannot exceed ${maxLength} characters`,
      );

      return null;
    }

    return normalized;
  };

  // =====================================
  // VALIDATE OPTIONAL DATE FIELD
  // =====================================

  const validateDateField = (
    field: string,
  ): string | null => {
    const raw = row.values[field];

    if (isEmptyImportValue(raw)) {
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

    if (normalized > getImportToday()) {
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
  // ADMISSION CHANNEL
  // =====================================

  const rawChannel =
    row.values[columns.CHANNEL];

  const normalizedChannel =
    normalizeImportEnum(rawChannel);

  let channel: AdmissionChannel | null =
    null;

  if (isEmptyImportValue(rawChannel)) {
    addError(
      columns.CHANNEL,
      STUDENT_IMPORT_ERROR_CODES.REQUIRED_FIELD,
      'Admission channel is required when admission information is provided',
    );
  } else if (
    isAllowedImportEnum(
      normalizedChannel,
      Object.values(AdmissionChannel),
    )
  ) {
    channel = normalizedChannel;
  } else {
    addError(
      columns.CHANNEL,
      STUDENT_IMPORT_ERROR_CODES.INVALID_VALUE,
      'Invalid admission channel',
    );
  }

  // =====================================
  // ADMISSION STATUS
  // =====================================

  const rawStatus =
    row.values[columns.STATUS];

  const normalizedStatus =
    normalizeImportEnum(rawStatus);

  let status: AdmissionStatus | null =
    null;

  if (isEmptyImportValue(rawStatus)) {
    addError(
      columns.STATUS,
      STUDENT_IMPORT_ERROR_CODES.REQUIRED_FIELD,
      'Admission status is required when admission information is provided',
    );
  } else if (
    isAllowedImportEnum(
      normalizedStatus,
      Object.values(AdmissionStatus),
    )
  ) {
    status = normalizedStatus;
  } else {
    addError(
      columns.STATUS,
      STUDENT_IMPORT_ERROR_CODES.INVALID_ADMISSION_STATUS,
      'Invalid admission status',
    );
  }

  // =====================================
  // HISTORICAL ADMISSION DATES
  // =====================================

  const submittedAt = validateDateField(
    columns.SUBMITTED_DATE,
  );

  const approvedAt = validateDateField(
    columns.APPROVAL_DATE,
  );

  // =====================================
  // VALIDATE DATE ORDER
  // =====================================

  if (
    submittedAt &&
    approvedAt &&
    approvedAt < submittedAt
  ) {
    addError(
      columns.APPROVAL_DATE,
      STUDENT_IMPORT_ERROR_CODES.INVALID_DATE,
      'Approval date cannot precede submitted date',
    );
  }

  // =====================================
  // APPROVED / ENROLLED STATUS
  // =====================================

  const isApprovedOrEnrolled =
    status === AdmissionStatus.APPROVED ||
    status === AdmissionStatus.ENROLLED;

  if (isApprovedOrEnrolled) {
    if (!submittedAt) {
      addWarning(
        columns.SUBMITTED_DATE,
        'MISSING_HISTORICAL_SUBMISSION_DATE',
        'Historical submission date is not available',
      );
    }

    if (!approvedAt) {
      addWarning(
        columns.APPROVAL_DATE,
        'MISSING_HISTORICAL_APPROVAL_DATE',
        'Historical approval date is not available',
      );
    }
  } else if (approvedAt) {
    addError(
      columns.APPROVAL_DATE,
      STUDENT_IMPORT_ERROR_CODES.INVALID_ADMISSION_STATUS,
      'Approval date is only allowed for approved or enrolled admissions',
    );
  }

  // =====================================
  // OTHER ADMISSION INFORMATION
  // =====================================

  const preferredCourse =
    validateTextField(
      columns.PREFERRED_COURSE,
      150,
    );

  const educationLevel =
    validateTextField(
      columns.EDUCATION_LEVEL,
      150,
    );

  const institution =
    validateTextField(
      columns.INSTITUTION,
      180,
    );

  const referralSource =
    validateTextField(
      columns.REFERRAL_SOURCE,
      100,
    );

  const reviewNotes =
    validateTextField(
      columns.REVIEW_NOTES,
      2000,
    );

  // =====================================
  // REVIEW NOTES VALIDATION
  // =====================================

  if (
    status === AdmissionStatus.MISSING_INFORMATION ||
    status === AdmissionStatus.ON_HOLD ||
    status === AdmissionStatus.REJECTED
  ) {
    if (!reviewNotes) {
      addError(
        columns.REVIEW_NOTES,
        STUDENT_IMPORT_ERROR_CODES.REQUIRED_FIELD,
        'Review notes are required for this admission status',
      );
    }
  }

  // =====================================
  // RETURN INVALID ADMISSION RESULT
  // =====================================

  if (
    errors.length > 0 ||
    channel === null ||
    status === null
  ) {
    return {
      admission: null,
      errors,
      warnings,
    };
  }

  // =====================================
  // NORMALIZED ADMISSION DATA
  // =====================================

  const admission: ImportAdmissionData = {
    channel,

    status,

    educationLevel,

    institution,

    preferredCourse,

    referralSource,

    submittedAt,

    approvedAt,

    reviewNotes,
  };

  return {
    admission,
    errors,
    warnings,
  };
}