import {
  AdmissionChannel,
  AdmissionStatus,
} from '../../admission/entities/admission-application.entity';

import {
  EnrollmentStatus,
} from '../../course/entities/course-enrollment.entity';

// =====================================
// STUDENT PERSONAL INFORMATION
// =====================================

export interface ImportStudentData {
  fullName: string;
  phone: string;
  email: string | null;
  alternatePhone: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  presentAddress: string | null;
  permanentAddress: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  emergencyContact: string | null;
  isActive: boolean;
}

// =====================================
// ADMISSION INFORMATION
// =====================================

export interface ImportAdmissionData {
  channel: AdmissionChannel;
  status: AdmissionStatus;
  educationLevel: string | null;
  institution: string | null;
  preferredCourse: string | null;
  referralSource: string | null;
  submittedAt: string | null;
  approvedAt: string | null;
  reviewNotes: string | null;
}

// =====================================
// EDUCATIONAL INFORMATION
// =====================================

export interface ImportEducationData {
  qualification: string;
  institution: string | null;
  boardOrUniversity: string | null;
  subjectOrGroup: string | null;
  passingYear: string | null;
  result: string | null;
}

// =====================================
// COURSE ENROLLMENT INFORMATION
// =====================================

export interface ImportEnrollmentData {
  courseCode: string;
  batchCode: string;
  status: EnrollmentStatus;
  feeAtEnrollment: string;
  enrolledOn: string;
  completedOn: string | null;
  notes: string | null;
}

// =====================================
// VALIDATION ISSUE
// =====================================

export interface StudentImportIssue {
  rowNumber: number;
  field: string;
  code: string;
  message: string;
}

// =====================================
// IMPORT ROW STATUS
// =====================================

export enum StudentImportRowStatus {
  VALID = 'VALID',
  DUPLICATE = 'DUPLICATE',
  INVALID = 'INVALID',
}

// =====================================
// PARSED STUDENT ROW
// ONE STUDENT = ONE EXCEL ROW
// =====================================

export interface ParsedStudentImportRow {
  rowNumber: number;

  student: ImportStudentData;

  admission: ImportAdmissionData | null;

  educations: ImportEducationData[];

  enrollments: ImportEnrollmentData[];
}

// =====================================
// VALIDATED IMPORT ROW
// =====================================

export interface ValidatedStudentImportRow
  extends ParsedStudentImportRow {
  status: StudentImportRowStatus;

  errors: StudentImportIssue[];

  warnings: StudentImportIssue[];
}

// =====================================
// IMPORT PREVIEW SUMMARY
// =====================================

export interface StudentImportPreviewSummary {
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  invalidRows: number;

  expectedStudents: number;
  expectedAdmissions: number;
  expectedEducationRecords: number;
  expectedEnrollments: number;
}

// =====================================
// IMPORT PREVIEW RESPONSE
// =====================================

export interface StudentImportPreview {
  fileName: string;

  fileHash: string;

  previewToken: string;

  summary: StudentImportPreviewSummary;

  rows: ValidatedStudentImportRow[];

  generatedAt: string;

  expiresAt: string;
}

// =====================================
// FINAL IMPORT SUMMARY
// =====================================

export interface StudentImportResultSummary {
  totalRows: number;
  successfulRows: number;
  duplicateRows: number;
  failedRows: number;

  createdStudents: number;
  createdAdmissions: number;
  createdEducationRecords: number;
  createdEnrollments: number;
}

// =====================================
// FINAL IMPORT RESPONSE
// =====================================

export interface StudentImportResult {
  importId: string;

  message: string;

  summary: StudentImportResultSummary;

  errors: StudentImportIssue[];

  completedAt: string;
}