
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  Repository,
} from 'typeorm';

import { Student } from '../student/entities/student.entity';
import { StudentActivity } from '../student/entities/student-activity.entity';
import { User } from '../user/entities/user.entity';

import {
  AcademyCourse,
  CourseStatus,
} from './entities/course.entity';

import {
  BatchStatus,
  CourseBatch,
} from './entities/course-batch.entity';

import {
  CourseEnrollment,
  EnrollmentStatus,
} from './entities/course-enrollment.entity';

import { CourseEnrollmentEvent } from './entities/course-enrollment-event.entity';

import {
  BatchQueryDto,
  CreateBatchDto,
  CreateCourseDto,
  CreateEnrollmentDto,
  EnrollmentQueryDto,
  EnrollmentStatusDto,
  PaginationDto,
  TransferEnrollmentDto,
  UpdateBatchDto,
  UpdateCourseDto,
} from './dto/course-batch.dto';

const OCCUPYING = [
  EnrollmentStatus.PENDING,
  EnrollmentStatus.ACTIVE,
  EnrollmentStatus.ON_HOLD,
];

const TRANSITIONS: Record<
  EnrollmentStatus,
  EnrollmentStatus[]
> = {
  [EnrollmentStatus.PENDING]: [
    EnrollmentStatus.ACTIVE,
    EnrollmentStatus.ON_HOLD,
    EnrollmentStatus.CANCELLED,
  ],

  [EnrollmentStatus.ACTIVE]: [
    EnrollmentStatus.ON_HOLD,
    EnrollmentStatus.COMPLETED,
    EnrollmentStatus.WITHDRAWN,
    EnrollmentStatus.CANCELLED,
  ],

  [EnrollmentStatus.ON_HOLD]: [
    EnrollmentStatus.ACTIVE,
    EnrollmentStatus.WITHDRAWN,
    EnrollmentStatus.CANCELLED,
  ],

  [EnrollmentStatus.COMPLETED]: [],
  [EnrollmentStatus.WITHDRAWN]: [],
  [EnrollmentStatus.TRANSFERRED]: [],
  [EnrollmentStatus.CANCELLED]: [],
};

@Injectable()
export class CourseService {
  constructor(
    @InjectRepository(AcademyCourse)
    private readonly courses: Repository<AcademyCourse>,

    @InjectRepository(CourseBatch)
    private readonly batches: Repository<CourseBatch>,

    @InjectRepository(CourseEnrollment)
    private readonly enrollments: Repository<CourseEnrollment>,

    private readonly dataSource: DataSource,
  ) {}

  // =====================================
  // PAGINATION
  // =====================================

  private pagination(
    page = 1,
    limit = 20,
    total = 0,
  ) {
    return {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }

  // =====================================
  // FIND COURSE OR THROW 404
  // =====================================

  private async courseOr404(
    id: string,
    manager?: EntityManager,
  ) {
    const value = await (
      manager?.getRepository(AcademyCourse) ??
      this.courses
    ).findOneBy({ id });

    if (!value) {
      throw new NotFoundException('Course not found');
    }

    return value;
  }

  // =====================================
  // FIND BATCH OR THROW 404
  // =====================================

  private async batchOr404(
    id: string,
    manager?: EntityManager,
  ) {
    const value = await (
      manager?.getRepository(CourseBatch) ??
      this.batches
    ).findOne({
      where: { id },
      relations: { course: true },
    });

    if (!value) {
      throw new NotFoundException('Batch not found');
    }

    return value;
  }

  // =====================================
  // FIND ENROLLMENT OR THROW 404
  // =====================================

  private async enrollmentOr404(
    id: string,
    manager?: EntityManager,
  ) {
    const value = await (
      manager?.getRepository(CourseEnrollment) ??
      this.enrollments
    ).findOne({
      where: { id },
      relations: {
        course: true,
        batch: true,
        student: true,
      },
    });

    if (!value) {
      throw new NotFoundException(
        'Enrollment not found',
      );
    }

    return value;
  }

  // =====================================
  // VALIDATE BATCH DATES
  // =====================================

  private validateDates(
    start?: string | null,
    end?: string | null,
  ) {
    if (start && end && end < start) {
      throw new BadRequestException(
        'End date cannot precede start date',
      );
    }
  }

  // =====================================
  // ENROLLMENT ACTIVITY HISTORY
  // =====================================

  private async history(
    manager: EntityManager,
    enrollment: CourseEnrollment,
    action: string,
    details: Record<string, unknown>,
    actorId: string,
  ) {
    await manager.save(
      CourseEnrollmentEvent,
      manager.create(CourseEnrollmentEvent, {
        enrollment,
        action,
        details,
        performedById: actorId,
      }),
    );

    await manager.save(
      StudentActivity,
      manager.create(StudentActivity, {
        student: enrollment.student,
        application: null,

        activityType: `ENROLLMENT_${action}`,

        description:
          `Course enrollment ${action
            .toLowerCase()
            .replace(/_/g, ' ')}`,

        metadata: {
          enrollmentId: enrollment.id,
          courseId: enrollment.course.id,
          batchId: enrollment.batch.id,
          ...details,
        },

        performedBy: {
          id: actorId,
        } as User,
      }),
    );
  }

  // =====================================
  // LOCK ENROLLMENT SCOPE
  // =====================================

  private async lockEnrollmentScope(
    manager: EntityManager,
    studentId: string,
    courseId: string,
  ) {
    await manager.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [`enroll:${studentId}:${courseId}`],
    );
  }

  // =====================================
  // CHECK BATCH CAPACITY
  // =====================================

  private async assertBatchSpace(
    manager: EntityManager,
    batch: CourseBatch,
    excludeId?: string,
  ) {
    if (batch.capacity === null) {
      return;
    }

    const query = manager
      .getRepository(CourseEnrollment)
      .createQueryBuilder('e')
      .where('e.batch_id = :batchId', {
        batchId: batch.id,
      })
      .andWhere('e.status IN (:...statuses)', {
        statuses: OCCUPYING,
      });

    if (excludeId) {
      query.andWhere('e.id <> :excludeId', {
        excludeId,
      });
    }

    const count = await query.getCount();

    if (count >= batch.capacity) {
      throw new ConflictException(
        'Batch capacity has been reached',
      );
    }
  }

  // =====================================
  // COURSE MANAGEMENT
  // =====================================

  // LIST COURSES

  async listCourses(query: PaginationDto) {
    const qb = this.courses.createQueryBuilder('c');

    if (query.search?.trim()) {
      qb.where(
        '(c.name ILIKE :q OR c.code ILIKE :q)',
        {
          q: `%${query.search.trim()}%`,
        },
      );
    }

    const [data, total] = await qb
      .orderBy('c.createdAt', 'DESC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    return {
      data,
      pagination: this.pagination(
        query.page,
        query.limit,
        total,
      ),
    };
  }

  // GET SINGLE COURSE

  getCourse(id: string) {
    return this.courseOr404(id);
  }

  // CREATE COURSE

  async createCourse(dto: CreateCourseDto) {
    const code = dto.code.trim().toUpperCase();

    const existing = await this.courses.findOneBy({
      code,
    });

    if (existing) {
      throw new ConflictException(
        'Course code already exists',
      );
    }

    const course = this.courses.create({
      code,
      name: dto.name.trim(),

      description:
        dto.description?.trim() || null,

      syllabus:
        dto.syllabus?.trim() || null,

      duration:
        dto.duration?.trim() || null,

      prerequisites:
        dto.prerequisites?.trim() || null,

      standardFee: dto.standardFee,
      status: CourseStatus.ACTIVE,
    });

    return this.courses.save(course);
  }

  // UPDATE COURSE

  async updateCourse(
    id: string,
    dto: UpdateCourseDto,
  ) {
    const course = await this.courseOr404(id);

    if (dto.name !== undefined) {
      course.name = dto.name.trim();
    }

    if (dto.description !== undefined) {
      course.description =
        dto.description?.trim() || null;
    }

    if (dto.syllabus !== undefined) {
      course.syllabus =
        dto.syllabus?.trim() || null;
    }

    if (dto.duration !== undefined) {
      course.duration =
        dto.duration?.trim() || null;
    }

    if (dto.prerequisites !== undefined) {
      course.prerequisites =
        dto.prerequisites?.trim() || null;
    }

    if (dto.standardFee !== undefined) {
      course.standardFee = dto.standardFee;
    }

    if (dto.status !== undefined) {
      course.status = dto.status;
    }

    return this.courses.save(course);
  }

  // =====================================
  // BATCH MANAGEMENT
  // =====================================

  // LIST BATCHES

  async listBatches(query: BatchQueryDto) {
    const qb = this.batches
      .createQueryBuilder('b')
      .innerJoinAndSelect(
        'b.course',
        'course',
      );

    if (query.courseId) {
      qb.andWhere(
        'course.id = :courseId',
        {
          courseId: query.courseId,
        },
      );
    }

    if (query.status) {
      qb.andWhere(
        'b.status = :status',
        {
          status: query.status,
        },
      );
    }

    if (query.search?.trim()) {
      qb.andWhere(
        `(
          b.batchCode ILIKE :q
          OR b.title ILIKE :q
          OR course.name ILIKE :q
        )`,
        {
          q: `%${query.search.trim()}%`,
        },
      );
    }

    const [data, total] = await qb
      .orderBy('b.createdAt', 'DESC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    return {
      data,
      pagination: this.pagination(
        query.page,
        query.limit,
        total,
      ),
    };
  }

  // GET SINGLE BATCH

  getBatch(id: string) {
    return this.batchOr404(id);
  }

  // CREATE BATCH

  async createBatch(dto: CreateBatchDto) {
    const course = await this.courseOr404(
      dto.courseId,
    );

    if (course.status !== CourseStatus.ACTIVE) {
      throw new BadRequestException(
        'Cannot add batches to inactive course',
      );
    }

    this.validateDates(
      dto.startDate,
      dto.endDate,
    );

    const batch = this.batches.create({
      course,

      batchCode: dto.batchCode.trim(),

      title: dto.title?.trim() || null,

      startDate: dto.startDate || null,

      endDate: dto.endDate || null,

      schedule: dto.schedule?.trim() || null,

      capacity: dto.capacity ?? null,

      instructorId: dto.instructorId ?? null,

      status: BatchStatus.PLANNED,
    });

    try {
      return await this.batches.save(batch);
    } catch (error) {
      if (
        (error as { code?: string }).code ===
        '23505'
      ) {
        throw new ConflictException(
          'Batch code already exists for this course',
        );
      }

      throw error;
    }
  }

  // UPDATE BATCH

  async updateBatch(
    id: string,
    dto: UpdateBatchDto,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const batch = await manager
          .getRepository(CourseBatch)
          .createQueryBuilder('b')
          .where('b.id = :id', { id })
          .setLock('pessimistic_write')
          .getOne();

        if (!batch) {
          throw new NotFoundException(
            'Batch not found',
          );
        }

        const start =
          dto.startDate === undefined
            ? batch.startDate
            : dto.startDate;

        const end =
          dto.endDate === undefined
            ? batch.endDate
            : dto.endDate;

        this.validateDates(start, end);

        if (
          dto.capacity !== undefined &&
          dto.capacity !== null
        ) {
          const occupied = await manager
            .getRepository(CourseEnrollment)
            .createQueryBuilder('e')
            .where('e.batch_id = :id', { id })
            .andWhere(
              'e.status IN (:...statuses)',
              {
                statuses: OCCUPYING,
              },
            )
            .getCount();

          if (dto.capacity < occupied) {
            throw new ConflictException(
              `Batch already has ${occupied} occupied seats`,
            );
          }
        }

        if (dto.title !== undefined) {
          batch.title = dto.title?.trim() || null;
        }

        if (dto.startDate !== undefined) {
          batch.startDate = dto.startDate;
        }

        if (dto.endDate !== undefined) {
          batch.endDate = dto.endDate;
        }

        if (dto.schedule !== undefined) {
          batch.schedule =
            dto.schedule?.trim() || null;
        }

        if (dto.capacity !== undefined) {
          batch.capacity = dto.capacity;
        }

        if (dto.instructorId !== undefined) {
          batch.instructorId = dto.instructorId;
        }

        if (dto.status !== undefined) {
          batch.status = dto.status;
        }

        return manager.save(batch);
      },
    );
  }

  // =====================================
  // ENROLLMENT MANAGEMENT
  // =====================================

  // LIST ENROLLMENTS

  async listEnrollments(
    query: EnrollmentQueryDto,
  ) {
    const qb = this.enrollments
      .createQueryBuilder('e')
      .innerJoinAndSelect(
        'e.student',
        'student',
      )
      .innerJoinAndSelect(
        'e.course',
        'course',
      )
      .innerJoinAndSelect(
        'e.batch',
        'batch',
      );

    if (query.studentId) {
      qb.andWhere(
        'student.id = :studentId',
        {
          studentId: query.studentId,
        },
      );
    }

    if (query.courseId) {
      qb.andWhere(
        'course.id = :courseId',
        {
          courseId: query.courseId,
        },
      );
    }

    if (query.batchId) {
      qb.andWhere(
        'batch.id = :batchId',
        {
          batchId: query.batchId,
        },
      );
    }

    if (query.status) {
      qb.andWhere(
        'e.status = :status',
        {
          status: query.status,
        },
      );
    }

    if (query.search?.trim()) {
      qb.andWhere(
        `(
          student.fullName ILIKE :q
          OR student.studentId ILIKE :q
          OR course.name ILIKE :q
          OR batch.batchCode ILIKE :q
        )`,
        {
          q: `%${query.search.trim()}%`,
        },
      );
    }

    const [data, total] = await qb
      .orderBy('e.createdAt', 'DESC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    return {
      data,
      pagination: this.pagination(
        query.page,
        query.limit,
        total,
      ),
    };
  }

  // GET SINGLE ENROLLMENT

  getEnrollment(id: string) {
    return this.enrollmentOr404(id);
  }

  // GET ENROLLMENT HISTORY

  async enrollmentHistory(id: string) {
    await this.enrollmentOr404(id);

    return this.dataSource
      .getRepository(CourseEnrollmentEvent)
      .find({
        where: {
          enrollment: { id },
        },
        order: {
          createdAt: 'ASC',
        },
      });
  }

  // =====================================
  // CREATE ENROLLMENT
  // =====================================

  async createEnrollment(
    dto: CreateEnrollmentDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const student = await manager.findOneBy(
          Student,
          {
            id: dto.studentId,
          },
        );

        if (!student) {
          throw new NotFoundException(
            'Student not found',
          );
        }

        if (!student.isActive) {
          throw new BadRequestException(
            'Student is inactive',
          );
        }

        const batch = await this.batchOr404(
          dto.batchId,
          manager,
        );

        const course = batch.course;

        if (
          course.status !== CourseStatus.ACTIVE
        ) {
          throw new BadRequestException(
            'Course is inactive',
          );
        }

        await this.lockEnrollmentScope(
          manager,
          student.id,
          course.id,
        );

        // Serialize seat allocation
        // for the target batch.

        await manager
          .getRepository(CourseBatch)
          .createQueryBuilder('b')
          .where('b.id = :id', {
            id: batch.id,
          })
          .setLock('pessimistic_write')
          .getOne();

        if (
          ![
            BatchStatus.PLANNED,
            BatchStatus.RUNNING,
          ].includes(batch.status)
        ) {
          throw new BadRequestException(
            'Batch is not accepting enrollments',
          );
        }

        const existing = await manager
          .getRepository(CourseEnrollment)
          .createQueryBuilder('e')
          .where(
            'e.student_id = :studentId',
            {
              studentId: student.id,
            },
          )
          .andWhere(
            'e.course_id = :courseId',
            {
              courseId: course.id,
            },
          )
          .andWhere(
            'e.status IN (:...statuses)',
            {
              statuses: OCCUPYING,
            },
          )
          .getOne();

        if (existing) {
          throw new ConflictException(
            'Student already has a current enrollment in this course',
          );
        }

        await this.assertBatchSpace(
          manager,
          batch,
        );

        const enrollment = await manager.save(
          CourseEnrollment,

          manager.create(CourseEnrollment, {
            student,
            course,
            batch,

            status: EnrollmentStatus.PENDING,

            feeAtEnrollment:
              course.standardFee,

            notes:
              dto.notes?.trim() || null,

            createdById: actorId,
          }),
        );

        await this.history(
          manager,
          enrollment,
          'CREATED',
          {
            status: enrollment.status,
            feeAtEnrollment:
              enrollment.feeAtEnrollment,
          },
          actorId,
        );

        return enrollment;
      },
    );
  }

    // =====================================
  // UPDATE ENROLLMENT STATUS
  // =====================================

  async updateEnrollmentStatus(
    id: string,
    dto: EnrollmentStatusDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const enrollment = await manager
          .getRepository(CourseEnrollment)
          .createQueryBuilder('e')
          .where('e.id = :id', { id })
          .setLock('pessimistic_write')
          .getOne();

        if (!enrollment) {
          throw new NotFoundException(
            'Enrollment not found',
          );
        }

        // =====================================
        // VALIDATE STATUS TRANSITION
        // =====================================

        if (
          !TRANSITIONS[enrollment.status].includes(
            dto.status,
          )
        ) {
          throw new BadRequestException(
            `Cannot change ${enrollment.status} to ${dto.status}`,
          );
        }

        const previous = enrollment.status;

        // =====================================
        // BANGLADESH LOCAL DATE
        // =====================================

        const dateParts = new Intl.DateTimeFormat(
          'en-GB',
          {
            timeZone: 'Asia/Dhaka',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          },
        ).formatToParts(new Date());

        const year = dateParts.find(
          (part) => part.type === 'year',
        )?.value;

        const month = dateParts.find(
          (part) => part.type === 'month',
        )?.value;

        const day = dateParts.find(
          (part) => part.type === 'day',
        )?.value;

        const today = `${year}-${month}-${day}`;

        // =====================================
        // COURSE COMPLETION DATE
        // =====================================

        if (
          dto.status === EnrollmentStatus.COMPLETED
        ) {
          const completedOn =
            dto.completedOn ?? today;

          if (
            !/^\d{4}-\d{2}-\d{2}$/.test(
              completedOn,
            )
          ) {
            throw new BadRequestException(
              'Completion date must be in YYYY-MM-DD format',
            );
          }

          const parsedDate = new Date(
            `${completedOn}T00:00:00Z`,
          );

          if (
            Number.isNaN(parsedDate.getTime()) ||
            parsedDate.toISOString().slice(0, 10) !==
              completedOn
          ) {
            throw new BadRequestException(
              'Invalid course completion date',
            );
          }

          if (completedOn < enrollment.enrolledOn) {
            throw new BadRequestException(
              'Completion date cannot precede enrollment date',
            );
          }

          if (completedOn > today) {
            throw new BadRequestException(
              'Completion date cannot be in the future',
            );
          }

          enrollment.completedOn = completedOn;
        } else {
          if (dto.completedOn != null) {
            throw new BadRequestException(
              'Completion date is only allowed for completed enrollments',
            );
          }
        }

        // =====================================
        // SAVE ENROLLMENT
        // =====================================

        enrollment.status = dto.status;

        await manager.save(enrollment);

        const detailed =
          await this.enrollmentOr404(
            id,
            manager,
          );

        // =====================================
        // ENROLLMENT & STUDENT ACTIVITY HISTORY
        // =====================================

        await this.history(
          manager,
          detailed,
          'STATUS_CHANGED',
          {
            from: previous,

            to: dto.status,

            reason:
              dto.reason?.trim() || null,

            ...(dto.status ===
            EnrollmentStatus.COMPLETED
              ? {
                  completedOn:
                    detailed.completedOn,
                }
              : {}),
          },
          actorId,
        );

        return detailed;
      },
    );
  }

  // =====================================
  // TRANSFER ENROLLMENT
  // =====================================

  async transferEnrollment(
    id: string,
    dto: TransferEnrollmentDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const enrollment =
          await this.enrollmentOr404(
            id,
            manager,
          );

        if (
          !OCCUPYING.includes(
            enrollment.status,
          )
        ) {
          throw new BadRequestException(
            'Only current enrollments may be transferred',
          );
        }

        const target =
          await this.batchOr404(
            dto.targetBatchId,
            manager,
          );

        if (
          target.course.id !==
          enrollment.course.id
        ) {
          throw new BadRequestException(
            'Transfers must remain within the same course',
          );
        }

        if (
          target.id === enrollment.batch.id
        ) {
          throw new BadRequestException(
            'Already assigned to this batch',
          );
        }

        await this.lockEnrollmentScope(
          manager,
          enrollment.student.id,
          enrollment.course.id,
        );

        // Lock both batch rows in stable order
        // to prevent transfer/seat races.

        for (
          const batchId of [
            enrollment.batch.id,
            target.id,
          ].sort()
        ) {
          await manager
            .getRepository(CourseBatch)
            .createQueryBuilder('b')
            .where(
              'b.id = :batchId',
              { batchId },
            )
            .setLock('pessimistic_write')
            .getOne();
        }

        if (
          ![
            BatchStatus.PLANNED,
            BatchStatus.RUNNING,
          ].includes(target.status)
        ) {
          throw new BadRequestException(
            'Destination batch is not accepting students',
          );
        }

        await this.assertBatchSpace(
          manager,
          target,
          enrollment.id,
        );

        const fromBatch =
          enrollment.batch.id;

        enrollment.batch = target;

        await manager.save(enrollment);

        await this.history(
          manager,
          enrollment,
          'TRANSFERRED',
          {
            fromBatchId: fromBatch,
            toBatchId: target.id,
            reason: dto.reason.trim(),
          },
          actorId,
        );

        return enrollment;
      },
    );
  }
}
