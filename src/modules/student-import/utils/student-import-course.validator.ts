import { EntityManager } from 'typeorm';

import {
  AdmissionStatus,
} from '../../admission/entities/admission-application.entity';

import {
  AcademyCourse,
  CourseStatus,
} from '../../course/entities/course.entity';

import {
  CourseBatch,
  BatchStatus,
} from '../../course/entities/course-batch.entity';

import {
  CourseEnrollment,
  EnrollmentStatus,
} from '../../course/entities/course-enrollment.entity';

import {
  ValidatedStudentImportRow,
  StudentImportRowStatus,
  ImportEnrollmentData,
} from '../interfaces/student-import.interface';

import {
  STUDENT_IMPORT_ERROR_CODES,
} from './student-import.constants';

// =====================================
// CURRENT ENROLLMENT STATUSES
// =====================================

const CURRENT_ENROLLMENT_STATUSES: EnrollmentStatus[] = [
  EnrollmentStatus.PENDING,
  EnrollmentStatus.ACTIVE,
  EnrollmentStatus.ON_HOLD,
];

// =====================================
// RESOLVED COURSE AND BATCH
// =====================================

export interface ResolvedImportEnrollment {
  data: ImportEnrollmentData;

  course: AcademyCourse;

  batch: CourseBatch;
}

// =====================================
// DATABASE VALIDATION RESULT
// =====================================

export interface CourseImportValidationResult {
  rows: ValidatedStudentImportRow[];

  resolvedEnrollments: Map<
    number,
    ResolvedImportEnrollment[]
  >;
}

// =====================================
// GENERATE COURSE / BATCH LOOKUP KEY
// =====================================

function getBatchKey(
  courseCode: string,
  batchCode: string,
): string {
  return JSON.stringify([
    courseCode,
    batchCode,
  ]);
}

// =====================================
// CHECK CURRENT ENROLLMENT
// =====================================

export function isCurrentImportEnrollment(
  status: EnrollmentStatus,
): boolean {
  return CURRENT_ENROLLMENT_STATUSES.includes(
    status,
  );
}

// =====================================
// VALIDATE COURSE AND BATCH DATABASE DATA
// =====================================

export async function validateStudentImportCourses(
  manager: EntityManager,
  rows: ValidatedStudentImportRow[],
): Promise<CourseImportValidationResult> {
  const checkedRows = rows.map(
    (row) => ({
      ...row,

      errors: [...row.errors],

      warnings: [...row.warnings],
    }),
  );

  const resolvedEnrollments = new Map<
    number,
    ResolvedImportEnrollment[]
  >();

  // =====================================
  // COLLECT VALID STUDENT ENROLLMENTS
  // =====================================

  const validRows = checkedRows.filter(
    (row) =>
      row.status ===
      StudentImportRowStatus.VALID,
  );

  const requestedEnrollments =
    validRows.flatMap(
      (row) => row.enrollments,
    );

  if (requestedEnrollments.length === 0) {
    return {
      rows: checkedRows,
      resolvedEnrollments,
    };
  }

  // =====================================
  // COLLECT UNIQUE COURSE CODES
  // =====================================

  const courseCodes = [
    ...new Set(
      requestedEnrollments.map(
        (enrollment) =>
          enrollment.courseCode,
      ),
    ),
  ];

  // =====================================
  // FETCH EXISTING COURSES
  // =====================================

  const courses = await manager
    .getRepository(AcademyCourse)
    .createQueryBuilder('course')
    .where(
      'course.code IN (:...courseCodes)',
      {
        courseCodes,
      },
    )
    .getMany();

  const courseMap = new Map(
    courses.map(
      (course) => [
        course.code,
        course,
      ],
    ),
  );

  // =====================================
  // COLLECT UNIQUE BATCH CODES
  // =====================================

  const batchCodes = [
    ...new Set(
      requestedEnrollments.map(
        (enrollment) =>
          enrollment.batchCode,
      ),
    ),
  ];

  // =====================================
  // FETCH EXISTING BATCHES
  // =====================================

  const batches =
    courses.length === 0
      ? []
      : await manager
          .getRepository(CourseBatch)
          .createQueryBuilder('batch')
          .innerJoinAndSelect(
            'batch.course',
            'course',
          )
          .where(
            'course.code IN (:...courseCodes)',
            {
              courseCodes,
            },
          )
          .andWhere(
            'batch.batchCode IN (:...batchCodes)',
            {
              batchCodes,
            },
          )
          .getMany();

  const batchMap = new Map(
    batches.map(
      (batch) => [
        getBatchKey(
          batch.course.code,
          batch.batchCode,
        ),
        batch,
      ],
    ),
  );

  // =====================================
  // FETCH EXISTING BATCH OCCUPANCY
  // =====================================

  const occupiedSeatMap =
    new Map<string, number>();

  const limitedBatchIds = batches
    .filter(
      (batch) =>
        batch.capacity !== null,
    )
    .map(
      (batch) => batch.id,
    );

  if (limitedBatchIds.length > 0) {
    const occupiedSeats = await manager
      .getRepository(CourseEnrollment)
      .createQueryBuilder('enrollment')
      .select(
        'enrollment.batch_id',
        'batchId',
      )
      .addSelect(
        'COUNT(*)',
        'occupied',
      )
      .where(
        'enrollment.batch_id IN (:...batchIds)',
        {
          batchIds: limitedBatchIds,
        },
      )
      .andWhere(
        'enrollment.status IN (:...statuses)',
        {
          statuses:
            CURRENT_ENROLLMENT_STATUSES,
        },
      )
      .groupBy(
        'enrollment.batch_id',
      )
      .getRawMany<{
        batchId: string;
        occupied: string;
      }>();

    for (const item of occupiedSeats) {
      occupiedSeatMap.set(
        item.batchId,
        Number(item.occupied),
      );
    }
  }

  // =====================================
  // TRACK PREVIEW SEAT RESERVATIONS
  // =====================================

  const reservedSeatMap =
    new Map<string, number>();

  // =====================================
  // VALIDATE EACH STUDENT ROW
  // =====================================

  for (const row of checkedRows) {
    if (
      row.status !==
      StudentImportRowStatus.VALID
    ) {
      continue;
    }

    const resolved:
      ResolvedImportEnrollment[] = [];

    const rowSeatMap =
      new Map<string, number>();

    // =====================================
    // ADD DATABASE VALIDATION ERROR
    // =====================================

    let enrollmentErrorCount = 0;

const addError = (
  field: string,
  code: string,
  message: string,
): void => {
  enrollmentErrorCount++;

  row.warnings.push({
    rowNumber: row.rowNumber,
    field,
    code,
    message: `${message}. Enrollment skipped.`,
  });
};

    // =====================================
    // ADD DATABASE VALIDATION WARNING
    // =====================================

    const addWarning = (
      field: string,
      code: string,
      message: string,
    ): void => {
      row.warnings.push({
        rowNumber: row.rowNumber,

        field,

        code,

        message,
      });
    };

    // =====================================
    // VALIDATE INDIVIDUAL ENROLLMENTS
    // =====================================

    for (
      const enrollment of row.enrollments
    ) {
      const field =
        `Enrollment (${enrollment.courseCode} / ${enrollment.batchCode})`;

      const previousErrorCount =
  enrollmentErrorCount;

      // =====================================
      // CHECK COURSE EXISTS
      // =====================================

      const course = courseMap.get(
        enrollment.courseCode,
      );

      if (!course) {
        addError(
          field,

          STUDENT_IMPORT_ERROR_CODES
            .COURSE_NOT_FOUND,

          'The specified course code does not exist',
        );

        continue;
      }

      // =====================================
      // CHECK BATCH EXISTS
      // =====================================

      const batch = batchMap.get(
        getBatchKey(
          enrollment.courseCode,
          enrollment.batchCode,
        ),
      );

      if (!batch) {
        addError(
          field,

          STUDENT_IMPORT_ERROR_CODES
            .BATCH_NOT_FOUND,

          'The specified batch does not exist under this course',
        );

        continue;
      }

      // =====================================
      // CHECK COURSE / BATCH RELATIONSHIP
      // =====================================

      if (batch.course.id !== course.id) {
        addError(
          field,

          STUDENT_IMPORT_ERROR_CODES
            .INVALID_VALUE,

          'The selected batch does not belong to the selected course',
        );

        continue;
      }

      const isCurrent =
        isCurrentImportEnrollment(
          enrollment.status,
        );

      // =====================================
      // CURRENT ENROLLMENT RULES
      // =====================================

      if (isCurrent) {
        if (!row.student.isActive) {
          addError(
            field,

            'INACTIVE_STUDENT_ENROLLMENT',

            'An inactive student cannot have a current enrollment',
          );
        }

        if (
          course.status !== CourseStatus.ACTIVE
        ) {
          addError(
            field,

            STUDENT_IMPORT_ERROR_CODES
              .COURSE_INACTIVE,

            'Current enrollment requires an active course',
          );
        }

        if (
          ![
            BatchStatus.PLANNED,
            BatchStatus.RUNNING,
          ].includes(batch.status)
        ) {
          addError(
            field,

            STUDENT_IMPORT_ERROR_CODES
              .INVALID_BATCH_STATUS,

            'The batch is not accepting current enrollments',
          );
        }
      }

      // =====================================
      // COMPLETED HISTORICAL ENROLLMENT
      // =====================================

      if (
        enrollment.status ===
        EnrollmentStatus.COMPLETED
      ) {
        if (
          ![
            BatchStatus.RUNNING,
            BatchStatus.COMPLETED,
          ].includes(batch.status)
        ) {
          addError(
            field,

            STUDENT_IMPORT_ERROR_CODES
              .INVALID_BATCH_STATUS,

            'Completed enrollments require a running or completed batch',
          );
        }

        if (
          batch.startDate &&
          enrollment.completedOn &&
          enrollment.completedOn <
            batch.startDate
        ) {
          addError(
            field,

            STUDENT_IMPORT_ERROR_CODES
              .INVALID_COMPLETION_DATE,

            'Course completion date cannot precede the batch start date',
          );
        }
      }

      // =====================================
      // WITHDRAWN / CANCELLED HISTORY
      // =====================================

      if (
        enrollment.status ===
          EnrollmentStatus.WITHDRAWN ||
        enrollment.status ===
          EnrollmentStatus.CANCELLED
      ) {
        addWarning(
          field,

          'HISTORICAL_ENROLLMENT',

          'This enrollment will be imported as a historical record',
        );
      }

      // =====================================
      // TRANSFERRED ENROLLMENT RESTRICTION
      // =====================================

      if (
        enrollment.status ===
        EnrollmentStatus.TRANSFERRED
      ) {
        addError(
          field,

          STUDENT_IMPORT_ERROR_CODES
            .INVALID_STATUS,

          'Transferred enrollments require manual review',
        );
      }

      // =====================================
      // INACTIVE HISTORICAL COURSE
      // =====================================

      if (
        !isCurrent &&
        course.status === CourseStatus.INACTIVE
      ) {
        addWarning(
          field,

          'HISTORICAL_INACTIVE_COURSE',

          'Historical enrollment belongs to an inactive course',
        );
      }

      // =====================================
      // HISTORICAL FEE DIFFERENCE
      // =====================================

      if (
        enrollment.feeAtEnrollment !==
        course.standardFee
      ) {
        addWarning(
          field,

          'COURSE_FEE_DIFFERENCE',

          'Imported course fee differs from the current standard fee. The imported fee will be preserved.',
        );
      }

      // =====================================
      // HISTORICAL COMPLETION DATE WARNING
      // =====================================

      if (
        enrollment.completedOn &&
        batch.endDate &&
        enrollment.completedOn >
          batch.endDate
      ) {
        addWarning(
          field,

          'COMPLETION_AFTER_BATCH_END',

          'Recorded completion date is later than the batch end date',
        );
      }

      // =====================================
      // SKIP INVALID ENROLLMENT
      // =====================================

      if (
  enrollmentErrorCount >
  previousErrorCount
) {
  continue;
}

      // =====================================
      // VALIDATE AVAILABLE BATCH CAPACITY
      // =====================================

      if (
        isCurrent &&
        batch.capacity !== null
      ) {
        const occupied =
          occupiedSeatMap.get(batch.id) ?? 0;

        const reserved =
          reservedSeatMap.get(batch.id) ?? 0;

        const currentRowReserved =
          rowSeatMap.get(batch.id) ?? 0;

        const totalOccupied =
          occupied +
          reserved +
          currentRowReserved;

        if (
          totalOccupied >= batch.capacity
        ) {
          addError(
            field,

            STUDENT_IMPORT_ERROR_CODES
              .BATCH_CAPACITY_REACHED,

            'The selected batch has no available seats',
          );

          continue;
        }

        rowSeatMap.set(
          batch.id,

          currentRowReserved + 1,
        );
      }

      // =====================================
      // STORE RESOLVED ENROLLMENT
      // =====================================

      resolved.push({
        data: enrollment,

        course,

        batch,
      });
    }

    // =====================================
// RETAIN ONLY VALID ENROLLMENTS
// =====================================

row.enrollments = resolved.map(
  (item) => item.data,
);

// =====================================
// SKIP ADMISSION WITHOUT VALID ENROLLMENT
// =====================================

if (
  row.admission &&
  row.admission.status ===
    AdmissionStatus.ENROLLED &&
  row.enrollments.length === 0
) {
  row.warnings.push({
    rowNumber: row.rowNumber,

    field: 'Admission Status',

    code:
      STUDENT_IMPORT_ERROR_CODES
        .INVALID_ADMISSION_STATUS,

    message:
      'Admission skipped because no valid course enrollment is available.',
  });

  row.admission = null;
}

// =====================================
// PRESERVE REQUIRED FIELD ERRORS
// =====================================

if (row.errors.length > 0) {
  row.status =
    StudentImportRowStatus.INVALID;

  continue;
}

    // =====================================
    // REGISTER VALID ROW SEAT ALLOCATION
    // =====================================

    for (
      const [batchId, seats] of rowSeatMap
    ) {
      const existing =
        reservedSeatMap.get(batchId) ?? 0;

      reservedSeatMap.set(
        batchId,
        existing + seats,
      );
    }

    resolvedEnrollments.set(
      row.rowNumber,
      resolved,
    );
  }

  // =====================================
  // RETURN DATABASE VALIDATION RESULT
  // =====================================

  return {
    rows: checkedRows,

    resolvedEnrollments,
  };
}

// =====================================
// LOCK ENROLLMENT SCOPE
// MUST RUN INSIDE A TRANSACTION
// =====================================

export async function lockImportEnrollmentScope(
  manager: EntityManager,
  studentId: string,
  courseId: string,
): Promise<void> {
  if (
    !manager.queryRunner
      ?.isTransactionActive
  ) {
    throw new Error(
      'Enrollment scope locking requires an active transaction',
    );
  }

  await manager.query(
    'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
    [
      `enroll:${studentId}:${courseId}`,
    ],
  );
}

// =====================================
// LOCK TARGET BATCHES
// MUST RUN INSIDE A TRANSACTION
// =====================================

export async function lockStudentImportBatches(
  manager: EntityManager,
  batchIds: string[],
): Promise<void> {
  if (
    !manager.queryRunner
      ?.isTransactionActive
  ) {
    throw new Error(
      'Batch locking requires an active transaction',
    );
  }

  const uniqueBatchIds = [
    ...new Set(batchIds),
  ].sort();

  for (
    const batchId of uniqueBatchIds
  ) {
    const batch = await manager
      .getRepository(CourseBatch)
      .createQueryBuilder('batch')
      .where(
        'batch.id = :batchId',
        {
          batchId,
        },
      )
      .setLock('pessimistic_write')
      .getOne();

    if (!batch) {
      throw new Error(
        'An import batch no longer exists',
      );
    }
  }
}