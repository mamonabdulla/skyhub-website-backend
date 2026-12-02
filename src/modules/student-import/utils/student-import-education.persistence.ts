import {
  BadRequestException,
} from '@nestjs/common';

import { EntityManager } from 'typeorm';

import {
  Student,
} from '../../student/entities/student.entity';

import {
  StudentEducation,
} from '../../student/entities/student-education.entity';

import {
  ValidatedStudentImportRow,
  StudentImportRowStatus,
} from '../interfaces/student-import.interface';

import {
  STUDENT_IMPORT_CONFIG,
} from './student-import.constants';

import {
  assertStudentImportTransaction,
} from './student-import-persistence.util';

// ========================================
// CREATE IMPORTED EDUCATION RECORDS
// ========================================

export async function createImportedEducations(
  manager: EntityManager,

  row: ValidatedStudentImportRow,

  student: Student,
): Promise<StudentEducation[]> {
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
      'Only valid student rows can create education records',
    );
  }

  // ========================================
  // STEP 3: VERIFY SAVED STUDENT
  // ========================================

  if (
    !student.id ||
    !student.studentId
  ) {
    throw new BadRequestException(
      'A saved student profile is required for education import',
    );
  }

  if (
    student.phone !== row.student.phone ||

    student.email !== row.student.email
  ) {
    throw new BadRequestException(
      'Education information does not match the imported student',
    );
  }

  // ========================================
  // STEP 4: SKIP EMPTY EDUCATION DATA
  // ========================================

  if (
    row.educations.length === 0
  ) {
    return [];
  }

  // ========================================
  // STEP 5: VERIFY MAXIMUM EDUCATION RECORDS
  // ========================================

  if (
    row.educations.length >
    STUDENT_IMPORT_CONFIG.MAX_EDUCATION_RECORDS
  ) {
    throw new BadRequestException(
      'Maximum allowed education records exceeded',
    );
  }

  // ========================================
  // STEP 6: GET EDUCATION REPOSITORY
  // ========================================

  const educationRepository =
    manager.getRepository(
      StudentEducation,
    );

  // ========================================
  // STEP 7: CREATE EDUCATION ENTITIES
  // ========================================

  const educationRecords =
    row.educations.map((data) => {
      if (
        !data.qualification.trim()
      ) {
        throw new BadRequestException(
          'Education qualification is required',
        );
      }

      return educationRepository.create({
        student,

        qualification:
          data.qualification,

        institution:
          data.institution,

        boardOrUniversity:
          data.boardOrUniversity,

        subjectOrGroup:
          data.subjectOrGroup,

        passingYear:
          data.passingYear,

        result:
          data.result,
      });
    });

  // ========================================
  // STEP 8: SAVE ALL EDUCATION RECORDS
  // ========================================

  const savedEducations =
    await educationRepository.save(
      educationRecords,
    );

  // ========================================
  // STEP 9: RETURN CREATED RECORDS
  // ========================================

  return savedEducations;
}