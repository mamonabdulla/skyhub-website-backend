import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';

import { EntityManager } from 'typeorm';

import {
  Student,
} from '../../student/entities/student.entity';

import {
  CourseEnrollment,
  EnrollmentStatus,
} from '../../course/entities/course-enrollment.entity';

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

import {
  ResolvedImportEnrollment,
  lockImportEnrollmentScope,
  lockStudentImportBatches,
  validateStudentImportCourses,
} from './student-import-course.validator';

// ========================================
// CURRENT ENROLLMENT STATUSES
// ========================================

const CURRENT_ENROLLMENT_STATUSES = [
  EnrollmentStatus.PENDING,
  EnrollmentStatus.ACTIVE,
  EnrollmentStatus.ON_HOLD,
];

// ========================================
// CHECK CURRENT ENROLLMENT STATUS
// ========================================

function isCurrentEnrollment(
  status: EnrollmentStatus,
): boolean {
  return CURRENT_ENROLLMENT_STATUSES.includes(
    status,
  );
}

// ========================================
// CREATE IMPORTED COURSE ENROLLMENTS
// ========================================

export async function createImportedEnrollments(
  manager: EntityManager,

  row: ValidatedStudentImportRow,

  student: Student,

  resolvedEnrollments: ResolvedImportEnrollment[],

  actorId: string,
): Promise<CourseEnrollment[]> {
  // ========================================
  // STEP 1: REQUIRE ACTIVE TRANSACTION
  // ========================================

  assertStudentImportTransaction(
    manager,
  );

  // ========================================
  // STEP 2: VERIFY VALIDATED ROW
  // ========================================

  if (
    row.status !==
      StudentImportRowStatus.VALID ||

    row.errors.length > 0
  ) {
    throw new BadRequestException(
      'Only valid student rows can create course enrollments',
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
      'A saved student profile is required for enrollment import',
    );
  }

  if (
    student.phone !== row.student.phone ||

    student.email !== row.student.email
  ) {
    throw new BadRequestException(
      'Enrollment information does not match the imported student',
    );
  }

  // ========================================
  // STEP 4: VALIDATE IMPORT ACTOR
  // ========================================

  if (
    typeof actorId !== 'string' ||

    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      actorId,
    )
  ) {
    throw new BadRequestException(
      'Invalid enrollment import user',
    );
  }

  // ========================================
  // STEP 5: VERIFY ENROLLMENT COUNT
  // ========================================

  if (
    row.enrollments.length !==
    resolvedEnrollments.length
  ) {
    throw new ConflictException(
      'Course enrollment validation data is incomplete',
    );
  }

  if (
    row.enrollments.length === 0
  ) {
    return [];
  }

  if (
    row.enrollments.length >
    STUDENT_IMPORT_CONFIG.MAX_ENROLLMENT_RECORDS
  ) {
    throw new BadRequestException(
      'Maximum allowed enrollment records exceeded',
    );
  }

  // ========================================
  // STEP 6: VERIFY COURSE AND BATCH MAPPING
  // ========================================

  for (
    let index = 0;
    index < resolvedEnrollments.length;
    index++
  ) {
    const resolved =
      resolvedEnrollments[index];

    const expected =
      row.enrollments[index];

    if (
      !resolved.course?.id ||

      !resolved.batch?.id ||

      resolved.course.code !==
        expected.courseCode ||

      resolved.batch.batchCode !==
        expected.batchCode ||

      resolved.batch.course?.id !==
        resolved.course.id ||

      resolved.data.status !==
        expected.status ||

      resolved.data.feeAtEnrollment !==
        expected.feeAtEnrollment ||

      resolved.data.enrolledOn !==
        expected.enrolledOn ||

      resolved.data.completedOn !==
        expected.completedOn ||

      resolved.data.notes !==
        expected.notes
    ) {
      throw new ConflictException(
        'Course or batch mapping has changed. Generate a new preview.',
      );
    }
  }

  // ========================================
  // STEP 7: LOCK STUDENT COURSE SCOPES
  // ========================================

  const courseIds = [
    ...new Set(
      resolvedEnrollments.map(
        (item) => item.course.id,
      ),
    ),
  ].sort();

  for (const courseId of courseIds) {
    await lockImportEnrollmentScope(
      manager,

      student.id,

      courseId,
    );
  }

  // ========================================
  // STEP 8: LOCK COURSE BATCHES
  // ========================================

  const batchIds = [
    ...new Set(
      resolvedEnrollments.map(
        (item) => item.batch.id,
      ),
    ),
  ].sort();

  await lockStudentImportBatches(
    manager,

    batchIds,
  );

  // ========================================
  // STEP 9: REVALIDATE AFTER LOCKING
  // ========================================

  const validationResult =
    await validateStudentImportCourses(
      manager,

      [row],
    );

  const checkedRow =
    validationResult.rows[0];

  if (
    !checkedRow ||

    checkedRow.status !==
      StudentImportRowStatus.VALID ||

    checkedRow.errors.length > 0
  ) {
    throw new ConflictException(
      'Course or batch availability has changed. Generate a new preview.',
    );
  }

  const freshEnrollments =
    validationResult.resolvedEnrollments.get(
      row.rowNumber,
    ) ?? [];

  if (
    freshEnrollments.length !==
    row.enrollments.length
  ) {
    throw new ConflictException(
      'Course enrollment validation could not be completed',
    );
  }

  for (
    let index = 0;
    index < freshEnrollments.length;
    index++
  ) {
    if (
      freshEnrollments[index].course.id !==
        resolvedEnrollments[index].course.id ||

      freshEnrollments[index].batch.id !==
        resolvedEnrollments[index].batch.id
    ) {
      throw new ConflictException(
        'Course or batch identity has changed. Generate a new preview.',
      );
    }
  }

  // ========================================
  // STEP 10: GET ENROLLMENT REPOSITORY
  // ========================================

  const enrollmentRepository =
    manager.getRepository(
      CourseEnrollment,
    );

  const savedEnrollments:
    CourseEnrollment[] = [];

  // ========================================
  // STEP 11: CREATE ENROLLMENTS
  // ========================================

  for (const resolved of freshEnrollments) {
    const data = resolved.data;

    // TRANSFERRED records require transfer
    // history and are not directly imported.

    if (
      data.status ===
      EnrollmentStatus.TRANSFERRED
    ) {
      throw new BadRequestException(
        'Transferred enrollments require manual review',
      );
    }

    // INACTIVE STUDENTS CANNOT HAVE
    // CURRENT ENROLLMENTS

    if (
      !student.isActive &&

      isCurrentEnrollment(
        data.status,
      )
    ) {
      throw new BadRequestException(
        'Inactive students cannot have current course enrollments',
      );
    }

    // ====================================
    // CHECK IDENTICAL EXISTING ENROLLMENT
    // ====================================

    const existingEnrollment =
      await enrollmentRepository
        .createQueryBuilder('enrollment')

        .where(
          'enrollment.student_id = :studentId',
          {
            studentId: student.id,
          },
        )

        .andWhere(
          'enrollment.course_id = :courseId',
          {
            courseId: resolved.course.id,
          },
        )

        .andWhere(
          'enrollment.batch_id = :batchId',
          {
            batchId: resolved.batch.id,
          },
        )

        .andWhere(
          'enrollment.enrolledOn = :enrolledOn',
          {
            enrolledOn: data.enrolledOn,
          },
        )

        .getOne();

    if (existingEnrollment) {
      throw new ConflictException(
        'An identical course enrollment already exists',
      );
    }

    // ====================================
    // CURRENT ENROLLMENT VALIDATION
    // ====================================

    if (
      isCurrentEnrollment(
        data.status,
      )
    ) {
      const currentEnrollment =
        await enrollmentRepository
          .createQueryBuilder('enrollment')

          .where(
            'enrollment.student_id = :studentId',
            {
              studentId: student.id,
            },
          )

          .andWhere(
            'enrollment.course_id = :courseId',
            {
              courseId: resolved.course.id,
            },
          )

          .andWhere(
            'enrollment.status IN (:...statuses)',
            {
              statuses:
                CURRENT_ENROLLMENT_STATUSES,
            },
          )

          .getOne();

      if (currentEnrollment) {
        throw new ConflictException(
          'Student already has a current enrollment for this course',
        );
      }

      // ==================================
      // FINAL BATCH CAPACITY CHECK
      // ==================================

      if (
        resolved.batch.capacity !== null &&
        resolved.batch.capacity !== undefined
      ) {
        const occupiedSeats =
          await enrollmentRepository
            .createQueryBuilder('enrollment')

            .where(
              'enrollment.batch_id = :batchId',
              {
                batchId: resolved.batch.id,
              },
            )

            .andWhere(
              'enrollment.status IN (:...statuses)',
              {
                statuses:
                  CURRENT_ENROLLMENT_STATUSES,
              },
            )

            .getCount();

        if (
          occupiedSeats >=
          resolved.batch.capacity
        ) {
          throw new ConflictException(
            'Course batch capacity has been reached',
          );
        }
      }
    }

    // ====================================
    // CREATE ENROLLMENT ENTITY
    // ====================================

    const enrollment =
      enrollmentRepository.create({
        student,

        course:
          resolved.course,

        batch:
          resolved.batch,

        status:
          data.status,

        feeAtEnrollment:
          data.feeAtEnrollment,

        enrolledOn:
          data.enrolledOn,

        completedOn:
          data.completedOn,

        notes:
          data.notes,

        createdById:
          actorId,
      });

    // ====================================
    // SAVE ENROLLMENT RECORD
    // ====================================

    const savedEnrollment =
      await enrollmentRepository.save(
        enrollment,
      );

    savedEnrollments.push(
      savedEnrollment,
    );
  }

  // ========================================
  // STEP 12: RETURN CREATED ENROLLMENTS
  // ========================================

  return savedEnrollments;
}