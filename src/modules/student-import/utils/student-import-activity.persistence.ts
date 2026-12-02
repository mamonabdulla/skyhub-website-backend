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
  StudentActivity,
} from '../../student/entities/student-activity.entity';

import {
  AdmissionApplication,
} from '../../admission/entities/admission-application.entity';

import {
  CourseEnrollment,
} from '../../course/entities/course-enrollment.entity';

import {
  CourseEnrollmentEvent,
} from '../../course/entities/course-enrollment-event.entity';

import {
  User,
} from '../../user/entities/user.entity';

import {
  STUDENT_IMPORT_ACTIVITY_TYPES,
  STUDENT_IMPORT_ENROLLMENT_EVENT,
} from './student-import.constants';

import {
  assertStudentImportTransaction,
} from './student-import-persistence.util';

// ========================================
// IMPORT ACTIVITY INPUT
// ========================================

export interface StudentImportActivityInput {
  importId: string;

  rowNumber: number;

  actorId: string;

  student: Student;

  admission: AdmissionApplication | null;

  educations: StudentEducation[];

  enrollments: CourseEnrollment[];
}

// ========================================
// IMPORT ACTIVITY RESULT
// ========================================

export interface StudentImportActivityResult {
  createdActivities: number;

  createdEnrollmentEvents: number;
}

// ========================================
// CREATE STUDENT IMPORT ACTIVITIES
// ========================================

export async function createStudentImportActivities(
  manager: EntityManager,

  input: StudentImportActivityInput,
): Promise<StudentImportActivityResult> {
  // ========================================
  // STEP 1: REQUIRE ACTIVE TRANSACTION
  // ========================================

  assertStudentImportTransaction(
    manager,
  );

  const {
    importId,
    rowNumber,
    actorId,
    student,
    admission,
    educations,
    enrollments,
  } = input;

  // ========================================
  // STEP 2: VALIDATE IMPORT CONTEXT
  // ========================================

  if (
    typeof importId !== 'string' ||

    !importId.trim() ||

    importId.length > 60
  ) {
    throw new BadRequestException(
      'Invalid student import ID',
    );
  }

  if (
    !Number.isInteger(rowNumber) ||

    rowNumber < 2
  ) {
    throw new BadRequestException(
      'Invalid student import row number',
    );
  }

  if (
    typeof actorId !== 'string' ||

    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      actorId,
    )
  ) {
    throw new BadRequestException(
      'Invalid student import user',
    );
  }

  if (
    !student.id ||

    !student.studentId
  ) {
    throw new BadRequestException(
      'A saved student profile is required',
    );
  }

  // ========================================
  // STEP 3: VERIFY RECORD RELATIONSHIPS
  // ========================================

  if (
    admission &&

    (
      !admission.id ||

      admission.student?.id !==
        student.id
    )
  ) {
    throw new BadRequestException(
      'Invalid imported admission relationship',
    );
  }

  for (const education of educations) {
    if (
      !education.id ||

      education.student?.id !==
        student.id
    ) {
      throw new BadRequestException(
        'Invalid imported education relationship',
      );
    }
  }

  for (const enrollment of enrollments) {
    if (
      !enrollment.id ||

      enrollment.student?.id !==
        student.id ||

      !enrollment.course?.id ||

      !enrollment.batch?.id ||

      enrollment.createdById !== actorId
    ) {
      throw new BadRequestException(
        'Invalid imported enrollment relationship',
      );
    }
  }

  // ========================================
  // STEP 4: VERIFY IMPORTING USER
  // ========================================

  const actor =
    await manager
      .getRepository(User)
      .findOne({
        where: {
          id: actorId,
        },

        select: {
          id: true,
        },
      });

  if (!actor) {
    throw new BadRequestException(
      'Student import user no longer exists',
    );
  }

  // ========================================
  // STEP 5: GET DATABASE REPOSITORIES
  // ========================================

  const activityRepository =
    manager.getRepository(
      StudentActivity,
    );

  const enrollmentEventRepository =
    manager.getRepository(
      CourseEnrollmentEvent,
    );

  const activities:
    StudentActivity[] = [];

  const enrollmentEvents:
    CourseEnrollmentEvent[] = [];

  // ========================================
  // COMMON IMPORT METADATA
  // ========================================

  const baseMetadata = {
    importId,

    rowNumber,

    source: 'EXCEL_BULK_IMPORT',
  };

  // ========================================
  // STEP 6: STUDENT IMPORT ACTIVITY
  // ========================================

  activities.push(
    activityRepository.create({
      student,

      application: null,

      activityType:
        STUDENT_IMPORT_ACTIVITY_TYPES
          .STUDENT_IMPORTED,

      description:
        'Student profile created through Excel bulk import.',

      metadata: {
        ...baseMetadata,

        studentId:
          student.id,
      },

      performedBy:
        actor,
    }),
  );

  // ========================================
  // STEP 7: ADMISSION IMPORT ACTIVITY
  // ========================================

  if (admission) {
    activities.push(
      activityRepository.create({
        student,

        application:
          admission,

        activityType:
          STUDENT_IMPORT_ACTIVITY_TYPES
            .ADMISSION_IMPORTED,

        description:
          'Historical admission record created through Excel bulk import.',

        metadata: {
          ...baseMetadata,

          admissionId:
            admission.id,

          channel:
            admission.channel,

          status:
            admission.status,
        },

        performedBy:
          actor,
      }),
    );
  }

  // ========================================
  // STEP 8: EDUCATION IMPORT ACTIVITIES
  // ========================================

  for (const education of educations) {
    activities.push(
      activityRepository.create({
        student,

        application: null,

        activityType:
          STUDENT_IMPORT_ACTIVITY_TYPES
            .EDUCATION_IMPORTED,

        description:
          'Education record created through Excel bulk import.',

        metadata: {
          ...baseMetadata,

          educationId:
            education.id,
        },

        performedBy:
          actor,
      }),
    );
  }

  // ========================================
  // STEP 9: ENROLLMENT IMPORT ACTIVITIES
  // ========================================

  for (const enrollment of enrollments) {
    const enrollmentDetails = {
      ...baseMetadata,

      enrollmentId:
        enrollment.id,

      courseId:
        enrollment.course.id,

      batchId:
        enrollment.batch.id,

      status:
        enrollment.status,
    };

    // ====================================
    // STUDENT ACTIVITY
    // ====================================

    activities.push(
      activityRepository.create({
        student,

        application: null,

        activityType:
          STUDENT_IMPORT_ACTIVITY_TYPES
            .ENROLLMENT_IMPORTED,

        description:
          'Course enrollment created through Excel bulk import.',

        metadata:
          enrollmentDetails,

        performedBy:
          actor,
      }),
    );

    // ====================================
    // COURSE ENROLLMENT EVENT
    // ====================================

    enrollmentEvents.push(
      enrollmentEventRepository.create({
        enrollment,

        action:
          STUDENT_IMPORT_ENROLLMENT_EVENT,

        details:
          enrollmentDetails,

        performedById:
          actor.id,
      }),
    );
  }

  // ========================================
  // STEP 10: SAVE STUDENT ACTIVITIES
  // ========================================

  const savedActivities =
    await activityRepository.save(
      activities,
    );

  // ========================================
  // STEP 11: SAVE ENROLLMENT EVENTS
  // ========================================

  const savedEnrollmentEvents =
    enrollmentEvents.length > 0

      ? await enrollmentEventRepository.save(
          enrollmentEvents,
        )

      : [];

  // ========================================
  // STEP 12: RETURN ACTIVITY SUMMARY
  // ========================================

  return {
    createdActivities:
      savedActivities.length,

    createdEnrollmentEvents:
      savedEnrollmentEvents.length,
  };
}