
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
  In,
  Not,
  Repository,
} from 'typeorm';

import {
  CourseBatch,
  BatchStatus,
} from '../course/entities/course-batch.entity';

import {
  CourseEnrollment,
  EnrollmentStatus,
} from '../course/entities/course-enrollment.entity';

import { Student } from '../student/entities/student.entity';

import {
  AttendanceSession,
  AttendanceSessionStatus,
} from './entities/attendance-session.entity';

import {
  AttendanceRecord,
  AttendanceStatus,
} from './entities/attendance-record.entity';

import {
  AttendanceSessionQueryDto,
  CreateAttendanceSessionDto,
  MarkAttendanceDto,
  StudentAttendanceQueryDto,
  UpdateAttendanceSessionDto,
} from './dto/attendance.dto';

type AttendanceCounts = {
  present: number;
  absent: number;
  late: number;
  excused: number;
};

@Injectable()
export class AttendanceService {
  constructor(
    @InjectRepository(AttendanceSession)
    private readonly sessions: Repository<AttendanceSession>,

    @InjectRepository(AttendanceRecord)
    private readonly records: Repository<AttendanceRecord>,

    @InjectRepository(CourseBatch)
    private readonly batches: Repository<CourseBatch>,

    @InjectRepository(CourseEnrollment)
    private readonly enrollments: Repository<CourseEnrollment>,

    @InjectRepository(Student)
    private readonly students: Repository<Student>,

    private readonly dataSource: DataSource,
  ) {}

  // =====================================
  // COMMON HELPERS
  // =====================================

  private async sessionOr404(
    id: string,
    manager?: EntityManager,
  ): Promise<AttendanceSession> {
    const repository = manager
      ? manager.getRepository(AttendanceSession)
      : this.sessions;

    const session = await repository.findOne({
      where: { id },
      relations: {
        batch: {
          course: true,
        },
      },
    });

    if (!session) {
      throw new NotFoundException(
        'Attendance session not found',
      );
    }

    return session;
  }

  private async batchOr404(
    id: string,
  ): Promise<CourseBatch> {
    const batch = await this.batches.findOne({
      where: { id },
      relations: {
        course: true,
      },
    });

    if (!batch) {
      throw new NotFoundException(
        'Batch not found',
      );
    }

    return batch;
  }

  private validateDate(date: string): void {
    const parts = date.split('-').map(Number);

    if (parts.length !== 3) {
      throw new BadRequestException(
        'Invalid session date',
      );
    }

    const [year, month, day] = parts;

    const parsed = new Date(
      Date.UTC(year, month - 1, day),
    );

    if (
      !Number.isInteger(year) ||
      !Number.isInteger(month) ||
      !Number.isInteger(day) ||
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() + 1 !== month ||
      parsed.getUTCDate() !== day
    ) {
      throw new BadRequestException(
        'Invalid session date',
      );
    }
  }

  private validateTimes(
    startTime: string | null,
    endTime: string | null,
  ): void {
    if (
      startTime &&
      endTime &&
      endTime <= startTime
    ) {
      throw new BadRequestException(
        'End time must be after start time',
      );
    }
  }

  private emptyCounts(): AttendanceCounts {
    return {
      present: 0,
      absent: 0,
      late: 0,
      excused: 0,
    };
  }

  private addCount(
    counts: AttendanceCounts,
    status: AttendanceStatus,
  ): void {
    switch (status) {
      case AttendanceStatus.PRESENT:
        counts.present++;
        break;

      case AttendanceStatus.ABSENT:
        counts.absent++;
        break;

      case AttendanceStatus.LATE:
        counts.late++;
        break;

      case AttendanceStatus.EXCUSED:
        counts.excused++;
        break;
    }
  }

  private calculateSummary(
    counts: AttendanceCounts,
  ) {
    const totalMarked =
      counts.present +
      counts.absent +
      counts.late +
      counts.excused;

    // Excused classes are excluded
    // from the attendance percentage.

    const countedClasses =
      counts.present +
      counts.absent +
      counts.late;

    const attendedClasses =
      counts.present +
      counts.late;

    const attendancePercentage =
      countedClasses > 0
        ? Math.round(
            (attendedClasses / countedClasses) *
              10000,
          ) / 100
        : null;

    return {
      ...counts,
      totalMarked,
      countedClasses,
      attendedClasses,
      attendancePercentage,
    };
  }

  // =====================================
  // SESSION MANAGEMENT
  // =====================================

  async createSession(
    dto: CreateAttendanceSessionDto,
    actorId: string,
  ) {
    const batch = await this.batchOr404(
      dto.batchId,
    );

    if (
      ![
        BatchStatus.PLANNED,
        BatchStatus.RUNNING,
      ].includes(batch.status)
    ) {
      throw new BadRequestException(
        'Cannot create attendance session for a completed or cancelled batch',
      );
    }

    this.validateDate(dto.sessionDate);

    this.validateTimes(
      dto.startTime ?? null,
      dto.endTime ?? null,
    );

    const session = this.sessions.create({
      batch,

      sessionDate: dto.sessionDate,

      startTime: dto.startTime ?? null,

      endTime: dto.endTime ?? null,

      topic: dto.topic.trim(),

      description:
        dto.description?.trim() || null,

      status:
        AttendanceSessionStatus.SCHEDULED,

      createdById: actorId,
    });

    return this.sessions.save(session);
  }

  // =====================================
  // LIST SESSIONS
  // =====================================

  async listSessions(
    query: AttendanceSessionQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.sessions
      .createQueryBuilder('session')
      .innerJoinAndSelect(
        'session.batch',
        'batch',
      )
      .innerJoinAndSelect(
        'batch.course',
        'course',
      );

    if (query.batchId) {
      qb.andWhere(
        'batch.id = :batchId',
        {
          batchId: query.batchId,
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

    if (query.status) {
      qb.andWhere(
        'session.status = :status',
        {
          status: query.status,
        },
      );
    }

    const [data, total] = await qb
      .orderBy(
        'session.sessionDate',
        'DESC',
      )
      .addOrderBy(
        'session.createdAt',
        'DESC',
      )
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data,

      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // =====================================
  // GET SINGLE SESSION
  // =====================================

  async getSession(id: string) {
    return this.sessionOr404(id);
  }

  // =====================================
  // UPDATE SESSION
  // =====================================

  async updateSession(
    id: string,
    dto: UpdateAttendanceSessionDto,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const repository =
          manager.getRepository(
            AttendanceSession,
          );

        const locked = await repository
          .createQueryBuilder('session')
          .where('session.id = :id', {
            id,
          })
          .setLock('pessimistic_write')
          .getOne();

        if (!locked) {
          throw new NotFoundException(
            'Attendance session not found',
          );
        }

        if (
          dto.status ===
            AttendanceSessionStatus.CANCELLED &&
          locked.status !==
            AttendanceSessionStatus.CANCELLED
        ) {
          const existingRecords =
            await manager.count(
              AttendanceRecord,
              {
                where: {
                  session: { id },
                },
              },
            );

          if (existingRecords > 0) {
            throw new ConflictException(
              'Cannot cancel a session with attendance records',
            );
          }
        }

        if (
          locked.status ===
            AttendanceSessionStatus.CANCELLED &&
          dto.status !== undefined &&
          dto.status !==
            AttendanceSessionStatus.CANCELLED
        ) {
          throw new BadRequestException(
            'Cancelled attendance sessions cannot be reopened',
          );
        }

        const startTime =
          dto.startTime === undefined
            ? locked.startTime
            : dto.startTime;

        const endTime =
          dto.endTime === undefined
            ? locked.endTime
            : dto.endTime;

        this.validateTimes(
          startTime,
          endTime,
        );

        if (
          dto.sessionDate !== undefined
        ) {
          this.validateDate(
            dto.sessionDate,
          );

          locked.sessionDate =
            dto.sessionDate;
        }

        if (
          dto.startTime !== undefined
        ) {
          locked.startTime =
            dto.startTime;
        }

        if (
          dto.endTime !== undefined
        ) {
          locked.endTime =
            dto.endTime;
        }

        if (
          dto.topic !== undefined
        ) {
          locked.topic =
            dto.topic.trim();
        }

        if (
          dto.description !== undefined
        ) {
          locked.description =
            dto.description?.trim() ||
            null;
        }

        if (
          dto.status !== undefined
        ) {
          locked.status =
            dto.status;
        }

        await repository.save(locked);

        return this.sessionOr404(
          id,
          manager,
        );
      },
    );
  }

  // =====================================
  // SESSION STUDENT ROSTER
  // =====================================

  async getRoster(
    sessionId: string,
  ) {
    const session =
      await this.sessionOr404(
        sessionId,
      );

    const enrollments =
      await this.enrollments.find({
        where: {
          batch: {
            id: session.batch.id,
          },
        },

        relations: {
          student: true,
        },

        order: {
          createdAt: 'ASC',
        },
      });

    const records =
      await this.records.find({
        where: {
          session: {
            id: sessionId,
          },
        },

        relations: {
          enrollment: true,
        },
      });

    const recordMap = new Map(
      records.map((record) => [
        record.enrollment.id,
        record,
      ]),
    );

    const students =
      enrollments
        .filter(
          (enrollment) =>
            enrollment.status !==
              EnrollmentStatus.CANCELLED &&
            enrollment.status !==
              EnrollmentStatus.WITHDRAWN,
        )
        .map((enrollment) => {
          const attendance =
            recordMap.get(
              enrollment.id,
            );

          return {
            enrollmentId:
              enrollment.id,

            enrollmentStatus:
              enrollment.status,

            student: {
              id:
                enrollment.student.id,

              studentId:
                enrollment.student.studentId,

              fullName:
                enrollment.student.fullName,

              phone:
                enrollment.student.phone,
            },

            canMark:
              enrollment.status ===
                EnrollmentStatus.ACTIVE ||
              !!attendance,

            attendance: attendance
              ? {
                  id: attendance.id,

                  status:
                    attendance.status,

                  remarks:
                    attendance.remarks,

                  markedById:
                    attendance.markedById,

                  updatedAt:
                    attendance.updatedAt,
                }
              : null,
          };
        });

    return {
      session,

      students,

      totalStudents:
        students.length,

      markedStudents:
        students.filter(
          (student) =>
            student.attendance !== null,
        ).length,
    };
  }

  // =====================================
  // BULK ATTENDANCE MARKING
  // =====================================

  async markAttendance(
    sessionId: string,
    dto: MarkAttendanceDto,
    actorId: string,
  ) {
    const ids =
      dto.records.map(
        (item) => item.enrollmentId,
      );

    if (
      new Set(ids).size !==
      ids.length
    ) {
      throw new BadRequestException(
        'Duplicate enrollment IDs are not allowed in one request',
      );
    }

    await this.dataSource.transaction(
      async (manager) => {
        // Lock session so two concurrent
        // attendance submissions do not
        // create duplicate records.

        const lockedSession =
          await manager
            .getRepository(
              AttendanceSession,
            )
            .createQueryBuilder(
              'session',
            )
            .where(
              'session.id = :sessionId',
              { sessionId },
            )
            .setLock(
              'pessimistic_write',
            )
            .getOne();

        if (!lockedSession) {
          throw new NotFoundException(
            'Attendance session not found',
          );
        }

        if (
          lockedSession.status ===
          AttendanceSessionStatus.CANCELLED
        ) {
          throw new BadRequestException(
            'Cannot mark attendance for a cancelled session',
          );
        }

        const session =
          await this.sessionOr404(
            sessionId,
            manager,
          );

        const enrollmentRepo =
          manager.getRepository(
            CourseEnrollment,
          );

        const recordRepo =
          manager.getRepository(
            AttendanceRecord,
          );

        const enrollments =
          await enrollmentRepo.find({
            where: {
              id: In(ids),
            },

            relations: {
              batch: true,
              student: true,
            },
          });

        const enrollmentMap =
          new Map(
            enrollments.map(
              (enrollment) => [
                enrollment.id,
                enrollment,
              ],
            ),
          );

        const existingRecords =
          await recordRepo.find({
            where: {
              session: {
                id: sessionId,
              },

              enrollment: {
                id: In(ids),
              },
            },

            relations: {
              enrollment: true,
            },
          });

        const existingMap =
          new Map(
            existingRecords.map(
              (record) => [
                record.enrollment.id,
                record,
              ],
            ),
          );

        for (
          const item of dto.records
        ) {
          const enrollment =
            enrollmentMap.get(
              item.enrollmentId,
            );

          if (!enrollment) {
            throw new NotFoundException(
              `Enrollment ${item.enrollmentId} not found`,
            );
          }

          if (
            enrollment.batch.id !==
            session.batch.id
          ) {
            throw new BadRequestException(
              `Student ${enrollment.student.studentId} does not belong to this batch`,
            );
          }

          const existing =
            existingMap.get(
              enrollment.id,
            );

          // New attendance requires
          // an ACTIVE enrollment.
          // Existing records may still
          // be corrected later.

          if (
            !existing &&
            enrollment.status !==
              EnrollmentStatus.ACTIVE
          ) {
            throw new BadRequestException(
              `Student ${enrollment.student.studentId} must have ACTIVE enrollment before attendance can be marked`,
            );
          }

          if (existing) {
            existing.status =
              item.status;

            existing.remarks =
              item.remarks?.trim() ||
              null;

            existing.markedById =
              actorId;

            await recordRepo.save(
              existing,
            );
          } else {
            const record =
              recordRepo.create({
                session,

                enrollment,

                status:
                  item.status,

                remarks:
                  item.remarks?.trim() ||
                  null,

                markedById:
                  actorId,
              });

            await recordRepo.save(
              record,
            );
          }
        }
      },
    );

    return {
      message:
        'Attendance saved successfully',

      sessionId,

      processed:
        dto.records.length,

      roster:
        await this.getRoster(
          sessionId,
        ),
    };
  }

  // =====================================
  // STUDENT ATTENDANCE REPORT
  // =====================================

  async getStudentReport(
    studentId: string,
    query: StudentAttendanceQueryDto,
  ) {
    const student =
      await this.students.findOneBy({
        id: studentId,
      });

    if (!student) {
      throw new NotFoundException(
        'Student not found',
      );
    }

    const qb = this.records
      .createQueryBuilder('record')
      .innerJoinAndSelect(
        'record.session',
        'session',
      )
      .innerJoinAndSelect(
        'session.batch',
        'batch',
      )
      .innerJoinAndSelect(
        'batch.course',
        'course',
      )
      .innerJoinAndSelect(
        'record.enrollment',
        'enrollment',
      )
      .innerJoin(
        'enrollment.student',
        'student',
      )
      .where(
        'student.id = :studentId',
        { studentId },
      )
      .andWhere(
        'session.status != :cancelled',
        {
          cancelled:
            AttendanceSessionStatus.CANCELLED,
        },
      );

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

    const records = await qb
      .orderBy(
        'session.sessionDate',
        'DESC',
      )
      .addOrderBy(
        'session.startTime',
        'DESC',
      )
      .getMany();

    const counts =
      this.emptyCounts();

    const history =
      records.map((record) => {
        this.addCount(
          counts,
          record.status,
        );

        return {
          id: record.id,

          enrollmentId:
            record.enrollment.id,

          course: {
            id:
              record.session.batch.course.id,

            name:
              record.session.batch.course.name,

            code:
              record.session.batch.course.code,
          },

          batch: {
            id:
              record.session.batch.id,

            batchCode:
              record.session.batch.batchCode,
          },

          session: {
            id:
              record.session.id,

            sessionDate:
              record.session.sessionDate,

            startTime:
              record.session.startTime,

            endTime:
              record.session.endTime,

            topic:
              record.session.topic,

            status:
              record.session.status,
          },

          attendanceStatus:
            record.status,

          remarks:
            record.remarks,

          updatedAt:
            record.updatedAt,
        };
      });

    return {
      student: {
        id: student.id,
        studentId: student.studentId,
        fullName: student.fullName,
      },

      summary:
        this.calculateSummary(
          counts,
        ),

      history,
    };
  }

  // =====================================
  // BATCH ATTENDANCE REPORT
  // =====================================

  async getBatchReport(
    batchId: string,
  ) {
    const batch =
      await this.batchOr404(
        batchId,
      );

    const sessions =
      await this.sessions.find({
        where: {
          batch: {
            id: batchId,
          },

          status: Not(
            AttendanceSessionStatus.CANCELLED,
          ),
        },

        order: {
          sessionDate: 'ASC',
        },
      });

    const sessionIds =
      sessions.map(
        (session) => session.id,
      );

    const records =
      sessionIds.length > 0
        ? await this.records.find({
            where: {
              session: {
                id: In(sessionIds),
              },
            },

            relations: {
              enrollment: {
                student: true,
              },
            },
          })
        : [];

    const enrollments =
      await this.enrollments.find({
        where: {
          batch: {
            id: batchId,
          },
        },

        relations: {
          student: true,
        },
      });

    const studentMap =
      new Map<
        string,
        {
          studentId: string;
          fullName: string;
          enrollmentId: string;
          enrollmentStatus: EnrollmentStatus;
          counts: AttendanceCounts;
        }
      >();

    for (
      const enrollment of enrollments
    ) {
      studentMap.set(
        enrollment.id,
        {
          studentId:
            enrollment.student.studentId,

          fullName:
            enrollment.student.fullName,

          enrollmentId:
            enrollment.id,

          enrollmentStatus:
            enrollment.status,

          counts:
            this.emptyCounts(),
        },
      );
    }

    for (
      const record of records
    ) {
      const enrollment =
        record.enrollment;

      let entry =
        studentMap.get(
          enrollment.id,
        );

      if (!entry) {
        entry = {
          studentId:
            enrollment.student.studentId,

          fullName:
            enrollment.student.fullName,

          enrollmentId:
            enrollment.id,

          enrollmentStatus:
            enrollment.status,

          counts:
            this.emptyCounts(),
        };

        studentMap.set(
          enrollment.id,
          entry,
        );
      }

      this.addCount(
        entry.counts,
        record.status,
      );
    }

    const students =
      Array.from(
        studentMap.values(),
      ).map((entry) => ({
        studentId:
          entry.studentId,

        fullName:
          entry.fullName,

        enrollmentId:
          entry.enrollmentId,

        enrollmentStatus:
          entry.enrollmentStatus,

        ...this.calculateSummary(
          entry.counts,
        ),
      }));

    return {
      batch: {
        id: batch.id,

        batchCode:
          batch.batchCode,

        title:
          batch.title,

        course: {
          id:
            batch.course.id,

          name:
            batch.course.name,
        },
      },

      totalSessions:
        sessions.length,

      totalStudents:
        students.length,

      students,
    };
  }
}
