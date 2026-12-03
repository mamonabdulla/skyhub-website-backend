import {
  ConflictException,
  BadRequestException,
} from '@nestjs/common';

import { EntityManager } from 'typeorm';

import { randomUUID } from 'node:crypto';

import {
  Student,
} from '../../student/entities/student.entity';

import {
  ValidatedStudentImportRow,
  StudentImportRowStatus,
} from '../interfaces/student-import.interface';

import {
  lockStudentImportIdentity,
  detectDatabaseStudentDuplicates,
} from './student-import-duplicate.validator';

// ========================================
// REQUIRE ACTIVE DATABASE TRANSACTION
// ========================================

export function assertStudentImportTransaction(
  manager: EntityManager,
): void {
  if (
    !manager.queryRunner
      ?.isTransactionActive
  ) {
    throw new Error(
      'Student import persistence requires an active database transaction',
    );
  }
}

// ========================================
// GENERATE STUDENT ID
// ========================================

export function generateImportedStudentId(): string {
  const year =
    new Date().getUTCFullYear();

  const uniquePart = randomUUID()
    .replace(/-/g, '')
    .slice(0, 16)
    .toUpperCase();

  return `STU-${year}-${uniquePart}`;
}

// ========================================
// CREATE IMPORTED STUDENT PROFILE
// ========================================

export async function createImportedStudent(
  manager: EntityManager,

  row: ValidatedStudentImportRow,
): Promise<Student> {
  // ========================================
  // STEP 1: REQUIRE ACTIVE TRANSACTION
  // ========================================

  assertStudentImportTransaction(
    manager,
  );

  // ========================================
  // STEP 2: VERIFY ROW VALIDATION STATUS
  // ========================================

  if (
    row.status !==
      StudentImportRowStatus.VALID ||

    row.errors.length > 0
  ) {
    throw new BadRequestException(
      'Only valid student rows can be imported',
    );
  }

  const data = row.student;

  if (
  !data.fullName.trim() ||
  !data.phone.trim() ||
  !data.presentAddress?.trim()
) {
  throw new BadRequestException(
    'Student name, phone number and present address are required',
  );
}

  // ========================================
  // STEP 3: LOCK STUDENT IDENTITY
  // ========================================

  await lockStudentImportIdentity(
    manager,

    data.phone,

    data.email,
  );

  // ========================================
  // STEP 4: RECHECK DATABASE DUPLICATES
  // ========================================

  const checkedRow:
    ValidatedStudentImportRow = {
      ...row,

      errors: [...row.errors],

      warnings: [...row.warnings],
    };

  const duplicates =
    await detectDatabaseStudentDuplicates(
      manager,

      [checkedRow],
    );

  if (duplicates.size > 0) {
    throw new ConflictException(
      'A student with the same phone number or email already exists',
    );
  }

  // ========================================
  // STEP 5: GET STUDENT REPOSITORY
  // ========================================

  const studentRepository =
    manager.getRepository(Student);

  // ========================================
  // STEP 6: CREATE STUDENT ENTITY
  // ========================================

  const student =
    studentRepository.create({
      studentId:
        generateImportedStudentId(),

      fullName:
        data.fullName,

      phone:
        data.phone,

      email:
  checkedRow.student.email ?? null,

      alternatePhone:
        data.alternatePhone,

      dateOfBirth:
        data.dateOfBirth,

      gender:
        data.gender,

      presentAddress:
        data.presentAddress,

      permanentAddress:
        data.permanentAddress,

      guardianName:
        data.guardianName,

      guardianPhone:
        data.guardianPhone,

      emergencyContact:
        data.emergencyContact,

      photo: null,

      isActive:
        data.isActive,
    });

  // ========================================
  // STEP 7: SAVE STUDENT PROFILE
  // ========================================

  const savedStudent =
    await studentRepository.save(
      student,
    );

  // ========================================
  // STEP 8: RETURN CREATED STUDENT
  // ========================================

  return savedStudent;
}