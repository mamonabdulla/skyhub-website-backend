import {
  BadRequestException,
} from '@nestjs/common';

import { EntityManager } from 'typeorm';

import { randomUUID } from 'node:crypto';

import {
  AdmissionApplication,
  AdmissionStatus,
} from '../../admission/entities/admission-application.entity';

import {
  Student,
} from '../../student/entities/student.entity';

import {
  ValidatedStudentImportRow,
  StudentImportRowStatus,
} from '../interfaces/student-import.interface';

import {
  assertStudentImportTransaction,
} from './student-import-persistence.util';

import {
  isValidImportDate,
} from './student-import.normalizer';

// ========================================
// GENERATE IMPORTED APPLICATION ID
// ========================================

export function generateImportedApplicationId(): string {
  const year =
    new Date().getUTCFullYear();

  const uniquePart = randomUUID()
    .replace(/-/g, '')
    .slice(0, 16)
    .toUpperCase();

  return `APP-${year}-${uniquePart}`;
}

// ========================================
// CONVERT HISTORICAL ADMISSION DATE
// ========================================

function convertAdmissionDate(
  value: string | null,
): Date | null {
  if (value === null) {
    return null;
  }

  if (!isValidImportDate(value)) {
    throw new BadRequestException(
      'Invalid historical admission date',
    );
  }

  return new Date(
    `${value}T00:00:00.000Z`,
  );
}

// ========================================
// CREATE IMPORTED ADMISSION RECORD
// ========================================

export async function createImportedAdmission(
  manager: EntityManager,

  row: ValidatedStudentImportRow,

  student: Student,
): Promise<AdmissionApplication | null> {
  // ========================================
  // STEP 1: REQUIRE ACTIVE TRANSACTION
  // ========================================

  assertStudentImportTransaction(
    manager,
  );

  // ========================================
  // STEP 2: VERIFY VALIDATED STUDENT ROW
  // ========================================

  if (
    row.status !==
      StudentImportRowStatus.VALID ||

    row.errors.length > 0
  ) {
    throw new BadRequestException(
      'Only valid student rows can create admission records',
    );
  }

  // ========================================
  // STEP 3: SKIP OPTIONAL ADMISSION
  // ========================================

  if (!row.admission) {
    return null;
  }

  // ========================================
  // STEP 4: VERIFY CREATED STUDENT
  // ========================================

  if (
    !student.id ||
    !student.studentId
  ) {
    throw new BadRequestException(
      'A saved student profile is required for admission import',
    );
  }

  if (
    student.phone !== row.student.phone ||

    student.email !== row.student.email
  ) {
    throw new BadRequestException(
      'Admission information does not match the imported student',
    );
  }

  const data = row.admission;

  // ========================================
  // STEP 5: VERIFY ADMISSION STATUS
  // ========================================

  if (
    data.status !==
      AdmissionStatus.APPROVED &&

    data.status !==
      AdmissionStatus.ENROLLED
  ) {
    throw new BadRequestException(
      'Only approved or enrolled admissions can be linked to imported students',
    );
  }

  // ========================================
  // STEP 6: VERIFY ENROLLMENT RELATIONSHIP
  // ========================================

  if (
    data.status ===
      AdmissionStatus.ENROLLED &&

    row.enrollments.length === 0
  ) {
    throw new BadRequestException(
      'An enrolled admission requires course enrollment information',
    );
  }

  // ========================================
  // STEP 7: CONVERT HISTORICAL DATES
  // ========================================

  const submittedAt =
    convertAdmissionDate(
      data.submittedAt,
    );

  const approvedAt =
    convertAdmissionDate(
      data.approvedAt,
    );

  if (
    submittedAt &&
    approvedAt &&
    approvedAt.getTime() <
      submittedAt.getTime()
  ) {
    throw new BadRequestException(
      'Admission approval date cannot precede submission date',
    );
  }

  // ========================================
  // STEP 8: GET ADMISSION REPOSITORY
  // ========================================

  const admissionRepository =
    manager.getRepository(
      AdmissionApplication,
    );

  // ========================================
  // STEP 9: CREATE ADMISSION ENTITY
  // ========================================

  const admission =
    admissionRepository.create({
      applicationId:
        generateImportedApplicationId(),

      // STUDENT PERSONAL INFORMATION

      fullName:
        student.fullName,

      phone:
        student.phone,

      email:
        student.email,

      alternatePhone:
        student.alternatePhone,

      dateOfBirth:
        student.dateOfBirth,

      gender:
        student.gender,

      address:
        student.presentAddress ??
        student.permanentAddress ??
        null,

      // ADMISSION INFORMATION

      educationLevel:
        data.educationLevel,

      institution:
        data.institution,

      preferredCourse:
        data.preferredCourse,

      referralSource:
        data.referralSource,

      channel:
        data.channel,

      status:
        data.status,

      reviewNotes:
        data.reviewNotes,

      // HISTORICAL ADMISSION DATES

      submittedAt,

      approvedAt,

      // STUDENT RELATIONSHIP

      student,

      // Historical assigned staff is unknown.
      // Do not assign the importing admin
      // as the original admission counselor.

      assignedStaff: null,
    });

  // ========================================
  // STEP 10: SAVE ADMISSION RECORD
  // ========================================

  const savedAdmission =
    await admissionRepository.save(
      admission,
    );

  // ========================================
  // STEP 11: RETURN SAVED ADMISSION
  // ========================================

  return savedAdmission;
}