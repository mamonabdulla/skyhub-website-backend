// =====================================
// STUDENT IMPORT TEMPLATE CONFIGURATION
// =====================================

export const STUDENT_IMPORT_CONFIG = {
  TEMPLATE_VERSION: '2.0',

  TEMPLATE_FILENAME:
    'SkyHub_Student_Import_Single_Row.xlsx',

  STUDENT_SHEET_NAME: 'Students',

  INSTRUCTION_SHEET_NAME: 'Instructions',

  HEADER_ROW: 1,

  FIRST_DATA_ROW: 2,

  MAX_ROWS: 1000,

  MAX_FILE_SIZE: 5 * 1024 * 1024,

  MAX_EDUCATION_RECORDS: 3,

  MAX_ENROLLMENT_RECORDS: 3,

  PREVIEW_EXPIRY_MINUTES: 15,

  ALLOWED_EXTENSION: '.xlsx',

  MIME_TYPE:
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;

// =====================================
// STUDENT PERSONAL INFORMATION
// =====================================

export const STUDENT_IMPORT_COLUMNS = {
  FULL_NAME: 'Full Name',

  PHONE: 'Phone',

  EMAIL: 'Email',

  ALTERNATE_PHONE: 'Alternate Phone',

  DATE_OF_BIRTH: 'Date of Birth',

  GENDER: 'Gender',

  PRESENT_ADDRESS: 'Present Address',

  PERMANENT_ADDRESS: 'Permanent Address',

  GUARDIAN_NAME: 'Guardian Name',

  GUARDIAN_PHONE: 'Guardian Phone',

  EMERGENCY_CONTACT: 'Emergency Contact',

  STUDENT_STATUS: 'Student Status',
} as const;

// =====================================
// ADMISSION INFORMATION
// =====================================

export const ADMISSION_IMPORT_COLUMNS = {
  CHANNEL: 'Admission Channel',

  STATUS: 'Admission Status',

  SUBMITTED_DATE: 'Submitted Date',

  APPROVAL_DATE: 'Approval Date',

  PREFERRED_COURSE: 'Preferred Course',

  EDUCATION_LEVEL: 'Education Level',

  INSTITUTION: 'Admission Institution',

  REFERRAL_SOURCE: 'Referral Source',

  REVIEW_NOTES: 'Review Notes',
} as const;

// =====================================
// EDUCATION COLUMN GENERATOR
// =====================================

export function getEducationImportColumns(
  index: number,
) {
  return {
    QUALIFICATION: `Education ${index} Qualification`,

    INSTITUTION: `Education ${index} Institution`,

    BOARD_OR_UNIVERSITY:
      `Education ${index} Board / University`,

    SUBJECT_OR_GROUP:
      `Education ${index} Subject / Group`,

    PASSING_YEAR: `Education ${index} Passing Year`,

    RESULT: `Education ${index} Result`,
  } as const;
}

// =====================================
// ENROLLMENT COLUMN GENERATOR
// =====================================

export function getEnrollmentImportColumns(
  index: number,
) {
  return {
    COURSE_CODE: `Enrollment ${index} Course Code`,

    BATCH_CODE: `Enrollment ${index} Batch Code`,

    STATUS: `Enrollment ${index} Status`,

    COURSE_FEE: `Enrollment ${index} Course Fee`,

    ENROLLMENT_DATE:
      `Enrollment ${index} Enrollment Date`,

    COMPLETION_DATE:
      `Enrollment ${index} Completion Date`,

    NOTES: `Enrollment ${index} Notes`,
  } as const;
}

// =====================================
// REQUIRED STUDENT COLUMNS
// =====================================

export const REQUIRED_STUDENT_IMPORT_COLUMNS = [
  STUDENT_IMPORT_COLUMNS.FULL_NAME,
  STUDENT_IMPORT_COLUMNS.PHONE,
] as const;

// =====================================
// COMPLETE TEMPLATE HEADER LIST
// =====================================

export const STUDENT_IMPORT_HEADERS: string[] = [
  ...Object.values(STUDENT_IMPORT_COLUMNS),

  ...Object.values(ADMISSION_IMPORT_COLUMNS),

  ...Array.from(
    {
      length:
        STUDENT_IMPORT_CONFIG.MAX_EDUCATION_RECORDS,
    },
    (_, index) =>
      Object.values(
        getEducationImportColumns(index + 1),
      ),
  ).flat(),

  ...Array.from(
    {
      length:
        STUDENT_IMPORT_CONFIG.MAX_ENROLLMENT_RECORDS,
    },
    (_, index) =>
      Object.values(
        getEnrollmentImportColumns(index + 1),
      ),
  ).flat(),
];

// =====================================
// STUDENT STATUS OPTIONS
// =====================================

export const STUDENT_IMPORT_STATUS_OPTIONS = [
  'ACTIVE',
  'INACTIVE',
] as const;

// =====================================
// IMPORT VALIDATION ERROR CODES
// =====================================

export const STUDENT_IMPORT_ERROR_CODES = {
  REQUIRED_FIELD: 'REQUIRED_FIELD',

  INVALID_VALUE: 'INVALID_VALUE',

  INVALID_PHONE: 'INVALID_PHONE',

  INVALID_EMAIL: 'INVALID_EMAIL',

  INVALID_DATE: 'INVALID_DATE',

  INVALID_STATUS: 'INVALID_STATUS',

  INVALID_AMOUNT: 'INVALID_AMOUNT',

  MAX_LENGTH_EXCEEDED: 'MAX_LENGTH_EXCEEDED',

  DUPLICATE_PHONE: 'DUPLICATE_PHONE',

  DUPLICATE_EMAIL: 'DUPLICATE_EMAIL',

  DUPLICATE_IN_FILE: 'DUPLICATE_IN_FILE',

  DUPLICATE_ENROLLMENT: 'DUPLICATE_ENROLLMENT',

  COURSE_NOT_FOUND: 'COURSE_NOT_FOUND',

  BATCH_NOT_FOUND: 'BATCH_NOT_FOUND',

  COURSE_INACTIVE: 'COURSE_INACTIVE',

  INVALID_BATCH_STATUS: 'INVALID_BATCH_STATUS',

  BATCH_CAPACITY_REACHED: 'BATCH_CAPACITY_REACHED',

  INVALID_COMPLETION_DATE: 'INVALID_COMPLETION_DATE',

  INVALID_ADMISSION_STATUS: 'INVALID_ADMISSION_STATUS',

  UNSUPPORTED_FORMULA: 'UNSUPPORTED_FORMULA',

  DATABASE_ERROR: 'DATABASE_ERROR',
} as const;

// =====================================
// IMPORT ACTIVITY TYPES
// =====================================

export const STUDENT_IMPORT_ACTIVITY_TYPES = {
  STUDENT_IMPORTED: 'STUDENT_BULK_IMPORTED',

  ADMISSION_IMPORTED: 'ADMISSION_BULK_IMPORTED',

  EDUCATION_IMPORTED: 'EDUCATION_BULK_IMPORTED',

  ENROLLMENT_IMPORTED: 'ENROLLMENT_BULK_IMPORTED',
} as const;

export const STUDENT_IMPORT_ENROLLMENT_EVENT =
  'BULK_IMPORTED';