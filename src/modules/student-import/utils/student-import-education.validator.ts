import {
  RawStudentImportRow,
} from './student-import.parser';

import {
  STUDENT_IMPORT_CONFIG,
  STUDENT_IMPORT_ERROR_CODES,
  getEducationImportColumns,
} from './student-import.constants';

import {
  ImportEducationData,
  StudentImportIssue,
} from '../interfaces/student-import.interface';

import {
  isEmptyImportValue,
  normalizeImportText,
  normalizeImportPassingYear,
  exceedsImportMaxLength,
  hasImportData,
  getImportToday,
} from './student-import.normalizer';

// =====================================
// EDUCATION VALIDATION RESULT
// =====================================

export interface EducationImportValidationResult {
  educations: ImportEducationData[];

  errors: StudentImportIssue[];

  warnings: StudentImportIssue[];
}

// =====================================
// VALIDATE STUDENT EDUCATION RECORDS
// =====================================

export function validateStudentEducationData(
  row: RawStudentImportRow,
): EducationImportValidationResult {
  const educations: ImportEducationData[] = [];

  const errors: StudentImportIssue[] = [];

  const warnings: StudentImportIssue[] = [];

  const educationKeys = new Set<string>();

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
  // VALIDATE EDUCATION TEXT FIELD
  // =====================================

  const validateTextField = (
    field: string,
    maxLength: number,
    required = false,
    allowNumber = false,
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

    if (
      typeof raw !== 'string' &&
      !(
        allowNumber &&
        typeof raw === 'number' &&
        Number.isFinite(raw)
      )
    ) {
      addError(
        field,
        STUDENT_IMPORT_ERROR_CODES.INVALID_VALUE,
        `${field} contains an invalid value`,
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
        `${field} contains unsupported or invalid characters`,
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
  // GET CURRENT BANGLADESH YEAR
  // =====================================

  const currentYear = Number(
    getImportToday().slice(0, 4),
  );

  // =====================================
  // PROCESS MULTIPLE EDUCATION RECORDS
  // =====================================

  for (
    let index = 1;
    index <=
      STUDENT_IMPORT_CONFIG.MAX_EDUCATION_RECORDS;
    index++
  ) {
    const columns =
      getEducationImportColumns(index);

    const educationValues =
      Object.values(columns).map(
        (field) => row.values[field],
      );

    // Skip completely empty education groups.

    if (!hasImportData(educationValues)) {
      continue;
    }

    const previousErrorCount =
      errors.length;

    // =====================================
    // QUALIFICATION
    // =====================================

    const qualification =
      validateTextField(
        columns.QUALIFICATION,
        100,
        true,
      );

    // =====================================
    // INSTITUTION
    // =====================================

    const institution =
      validateTextField(
        columns.INSTITUTION,
        180,
      );

    // =====================================
    // BOARD / UNIVERSITY
    // =====================================

    const boardOrUniversity =
      validateTextField(
        columns.BOARD_OR_UNIVERSITY,
        120,
      );

    // =====================================
    // SUBJECT / GROUP
    // =====================================

    const subjectOrGroup =
      validateTextField(
        columns.SUBJECT_OR_GROUP,
        100,
      );

    // =====================================
    // PASSING YEAR
    // =====================================

    const rawPassingYear =
      row.values[columns.PASSING_YEAR];

    let passingYear: string | null = null;

    if (
      !isEmptyImportValue(rawPassingYear)
    ) {
      const normalizedYear =
        normalizeImportPassingYear(
          rawPassingYear,
        );

      if (!normalizedYear) {
        addError(
          columns.PASSING_YEAR,
          STUDENT_IMPORT_ERROR_CODES.INVALID_VALUE,
          'Passing year must contain four digits',
        );
      } else if (
        Number(normalizedYear) < 1 ||
        Number(normalizedYear) > currentYear
      ) {
        addError(
          columns.PASSING_YEAR,
          STUDENT_IMPORT_ERROR_CODES.INVALID_VALUE,
          'Passing year must be a valid year and cannot be in the future',
        );
      } else {
        passingYear = normalizedYear;
      }
    }

    // =====================================
    // RESULT / GPA / CGPA
    // =====================================

    const result =
      validateTextField(
        columns.RESULT,
        30,
        false,
        true,
      );

    // =====================================
    // SKIP INVALID EDUCATION RECORD
    // =====================================

    if (
      errors.length >
        previousErrorCount ||
      qualification === null
    ) {
      continue;
    }

    // =====================================
    // DUPLICATE EDUCATION DETECTION
    // =====================================

    const educationKey = JSON.stringify(
      [
        qualification,
        institution,
        boardOrUniversity,
        subjectOrGroup,
        passingYear,
        result,
      ].map((value) =>
        value?.toLowerCase()
          .replace(/\s+/g, ' ')
          .trim() ?? '',
      ),
    );

    if (educationKeys.has(educationKey)) {
      addError(
        columns.QUALIFICATION,
        'DUPLICATE_EDUCATION',
        'The same educational record appears more than once in this student row',
      );

      continue;
    }

    educationKeys.add(educationKey);

    // =====================================
    // NORMALIZED EDUCATION RECORD
    // =====================================

    const education: ImportEducationData = {
      qualification,

      institution,

      boardOrUniversity,

      subjectOrGroup,

      passingYear,

      result,
    };

    educations.push(education);
  }

  // =====================================
  // RETURN VALIDATION RESULT
  // =====================================

  return {
    educations,
    errors,
    warnings,
  };
}