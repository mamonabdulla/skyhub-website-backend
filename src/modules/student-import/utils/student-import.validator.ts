import { isEmail } from 'class-validator';

import {
  RawStudentImportRow,
  RawStudentImportValue,
} from './student-import.parser';

import {
  STUDENT_IMPORT_COLUMNS,
  STUDENT_IMPORT_ERROR_CODES,
} from './student-import.constants';

import {
  ImportStudentData,
  StudentImportIssue,
} from '../interfaces/student-import.interface';

import {
  isEmptyImportValue,
  normalizeImportText,
  normalizeImportPhone,
  isValidImportPhone,
  normalizeImportEmail,
  normalizeImportDate,
  normalizeImportActiveStatus,
  exceedsImportMaxLength,
  getImportToday,
} from './student-import.normalizer';

// =====================================
// VALIDATION RESULT
// =====================================

export interface StudentPersonalValidationResult {
  student: ImportStudentData;

  errors: StudentImportIssue[];

  warnings: StudentImportIssue[];
}

// =====================================
// VALIDATE STUDENT PERSONAL INFORMATION
// =====================================

export function validateStudentPersonalData(
  row: RawStudentImportRow,
): StudentPersonalValidationResult {
  const errors: StudentImportIssue[] = [
    ...row.errors,
  ];

  const warnings: StudentImportIssue[] = [];

  // =====================================
  // GET RAW EXCEL VALUE
  // =====================================

  const getValue = (
    field: string,
  ): RawStudentImportValue | undefined => {
    return row.values[field];
  };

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
  // VALIDATE TEXT FIELD
  // =====================================

  const validateTextField = (
    field: string,
    maxLength: number,
    required = false,
  ): string | null => {
    const raw = getValue(field);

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

    if (!normalized) {
      addError(
        field,
        STUDENT_IMPORT_ERROR_CODES.INVALID_VALUE,
        `${field} contains an invalid value`,
      );

      return null;
    }

    if (normalized.includes('\u0000')) {
      addError(
        field,
        STUDENT_IMPORT_ERROR_CODES.INVALID_VALUE,
        `${field} contains unsupported characters`,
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
  // VALIDATE PHONE FIELD
  // =====================================

  const validatePhoneField = (
    field: string,
    required = false,
  ): string | null => {
    const raw = getValue(field);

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

    if (typeof raw !== 'string') {
      addError(
        field,
        STUDENT_IMPORT_ERROR_CODES.INVALID_PHONE,
        `${field} must be stored as text in Excel to preserve leading zeros`,
      );

      return null;
    }

    const normalized =
      normalizeImportPhone(raw);

    if (
      !normalized ||
      !isValidImportPhone(normalized)
    ) {
      addError(
        field,
        STUDENT_IMPORT_ERROR_CODES.INVALID_PHONE,
        `${field} is not a valid phone number format`,
      );

      return null;
    }

    return normalized;
  };

  // =====================================
  // FULL NAME
  // =====================================

  const fullName = validateTextField(
    STUDENT_IMPORT_COLUMNS.FULL_NAME,
    150,
    true,
  );

  // =====================================
  // PRIMARY PHONE
  // =====================================

  const phone = validatePhoneField(
    STUDENT_IMPORT_COLUMNS.PHONE,
    true,
  );

  // =====================================
  // EMAIL ADDRESS
  // =====================================

  const rawEmail = getValue(
    STUDENT_IMPORT_COLUMNS.EMAIL,
  );

  let email: string | null = null;

  if (!isEmptyImportValue(rawEmail)) {
    const normalizedEmail =
      normalizeImportEmail(rawEmail);

    if (
      !normalizedEmail ||
      !isEmail(normalizedEmail)
    ) {
      addError(
        STUDENT_IMPORT_COLUMNS.EMAIL,
        STUDENT_IMPORT_ERROR_CODES.INVALID_EMAIL,
        'Invalid email address',
      );
    } else if (
      exceedsImportMaxLength(
        normalizedEmail,
        180,
      )
    ) {
      addError(
        STUDENT_IMPORT_COLUMNS.EMAIL,
        STUDENT_IMPORT_ERROR_CODES.MAX_LENGTH_EXCEEDED,
        'Email cannot exceed 180 characters',
      );
    } else {
      email = normalizedEmail;
    }
  }

  // =====================================
  // ALTERNATE PHONE
  // =====================================

  const alternatePhone =
    validatePhoneField(
      STUDENT_IMPORT_COLUMNS.ALTERNATE_PHONE,
    );

  if (
    phone &&
    alternatePhone &&
    phone === alternatePhone
  ) {
    addWarning(
      STUDENT_IMPORT_COLUMNS.ALTERNATE_PHONE,
      'SAME_AS_PRIMARY_PHONE',
      'Alternate phone is the same as the primary phone',
    );
  }

  // =====================================
  // DATE OF BIRTH
  // =====================================

  const rawDateOfBirth = getValue(
    STUDENT_IMPORT_COLUMNS.DATE_OF_BIRTH,
  );

  let dateOfBirth: string | null = null;

  if (!isEmptyImportValue(rawDateOfBirth)) {
    const normalizedDate =
      normalizeImportDate(
        rawDateOfBirth,
      );

    if (!normalizedDate) {
      addError(
        STUDENT_IMPORT_COLUMNS.DATE_OF_BIRTH,
        STUDENT_IMPORT_ERROR_CODES.INVALID_DATE,
        'Date of birth must be a valid YYYY-MM-DD date',
      );
    } else if (
      normalizedDate > getImportToday()
    ) {
      addError(
        STUDENT_IMPORT_COLUMNS.DATE_OF_BIRTH,
        STUDENT_IMPORT_ERROR_CODES.INVALID_DATE,
        'Date of birth cannot be in the future',
      );
    } else {
      dateOfBirth = normalizedDate;
    }
  }

  // =====================================
  // GENDER
  // =====================================

  const gender = validateTextField(
    STUDENT_IMPORT_COLUMNS.GENDER,
    30,
  );

  // =====================================
  // ADDRESS INFORMATION
  // =====================================

  const presentAddress =
    validateTextField(
      STUDENT_IMPORT_COLUMNS.PRESENT_ADDRESS,
      2000,
    );

  const permanentAddress =
    validateTextField(
      STUDENT_IMPORT_COLUMNS.PERMANENT_ADDRESS,
      2000,
    );

  // =====================================
  // GUARDIAN INFORMATION
  // =====================================

  const guardianName =
    validateTextField(
      STUDENT_IMPORT_COLUMNS.GUARDIAN_NAME,
      150,
    );

  const guardianPhone =
    validatePhoneField(
      STUDENT_IMPORT_COLUMNS.GUARDIAN_PHONE,
    );

  const emergencyContact =
    validatePhoneField(
      STUDENT_IMPORT_COLUMNS.EMERGENCY_CONTACT,
    );

  // =====================================
  // STUDENT ACTIVE STATUS
  // =====================================

  const rawStatus = getValue(
    STUDENT_IMPORT_COLUMNS.STUDENT_STATUS,
  );

  const normalizedStatus =
    normalizeImportActiveStatus(rawStatus);

  if (normalizedStatus === null) {
    addError(
      STUDENT_IMPORT_COLUMNS.STUDENT_STATUS,
      STUDENT_IMPORT_ERROR_CODES.INVALID_STATUS,
      'Student status must be ACTIVE or INACTIVE',
    );
  }

  // =====================================
  // NORMALIZED STUDENT DATA
  // =====================================

  const student: ImportStudentData = {
    fullName: fullName ?? '',

    phone: phone ?? '',

    email,

    alternatePhone,

    dateOfBirth,

    gender,

    presentAddress,

    permanentAddress,

    guardianName,

    guardianPhone,

    emergencyContact,

    isActive: normalizedStatus ?? true,
  };

  return {
    student,
    errors,
    warnings,
  };
}