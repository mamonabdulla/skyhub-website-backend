import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import {
  DataSource,
  In,
  MoreThanOrEqual,
  Repository,
} from 'typeorm';

import { Student } from
  '../student/entities/student.entity';

import {
  AdmissionApplication,
  AdmissionStatus,
} from '../admission/entities/admission-application.entity';

import {
  AcademyCourse,
  CourseStatus,
} from '../course/entities/course.entity';

import {
  CourseBatch,
  BatchStatus,
} from '../course/entities/course-batch.entity';

import {
  CourseEnrollment,
  EnrollmentStatus,
} from '../course/entities/course-enrollment.entity';

import {
  AttendanceSession,
  AttendanceSessionStatus,
} from '../attendance/entities/attendance-session.entity';

import {
  AttendanceRecord,
  AttendanceStatus,
} from '../attendance/entities/attendance-record.entity';

import {
  FeeTransactionStatus,
  FeeTransactionType,
} from '../finance/entities/student-fee-transaction.entity';

// =====================================
// DASHBOARD BUSINESS RULES
// =====================================

const OCCUPYING_STATUSES = [
  EnrollmentStatus.PENDING,
  EnrollmentStatus.ACTIVE,
  EnrollmentStatus.ON_HOLD,
];

const CONFIRMED_STATUSES = [
  EnrollmentStatus.ACTIVE,
  EnrollmentStatus.COMPLETED,
];

const PENDING_ADMISSION_STATUSES = [
  AdmissionStatus.ENQUIRY,
  AdmissionStatus.COUNSELING,
  AdmissionStatus.APPLICATION_SUBMITTED,
  AdmissionStatus.MISSING_INFORMATION,
  AdmissionStatus.ON_HOLD,
];

type StatusCount = {
  status: string;
  total: number | string;
};

// =====================================
// DASHBOARD SERVICE
// =====================================

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Student)
    private readonly students:
      Repository<Student>,

    @InjectRepository(AdmissionApplication)
    private readonly admissions:
      Repository<AdmissionApplication>,

    @InjectRepository(AcademyCourse)
    private readonly courses:
      Repository<AcademyCourse>,

    @InjectRepository(CourseBatch)
    private readonly batches:
      Repository<CourseBatch>,

    @InjectRepository(CourseEnrollment)
    private readonly enrollments:
      Repository<CourseEnrollment>,

    @InjectRepository(AttendanceSession)
    private readonly sessions:
      Repository<AttendanceSession>,

    @InjectRepository(AttendanceRecord)
    private readonly attendanceRecords:
      Repository<AttendanceRecord>,

    private readonly dataSource: DataSource,
  ) {}

  // =====================================
  // BANGLADESH LOCAL DATE
  // =====================================

  private getToday(): string {
    const parts = new Intl.DateTimeFormat(
      'en-GB',
      {
        timeZone: 'Asia/Dhaka',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      },
    ).formatToParts(new Date());

    const year = parts.find(
      (part) => part.type === 'year',
    )?.value;

    const month = parts.find(
      (part) => part.type === 'month',
    )?.value;

    const day = parts.find(
      (part) => part.type === 'day',
    )?.value;

    return `${year}-${month}-${day}`;
  }

  private getMonthStart(): string {
    return `${this.getToday().slice(0, 7)}-01`;
  }

  // =====================================
  // STATUS COUNT HELPER
  // =====================================

  private statusMap(
    rows: StatusCount[],
  ): Record<string, number> {
    return Object.fromEntries(
      rows.map((row) => [
        row.status,
        Number(row.total),
      ]),
    );
  }

  // =====================================
  // STUDENT OVERVIEW
  // =====================================

  private async getStudentStatistics() {
    const [
      totalStudents,
      activeStudents,
      inactiveStudents,
    ] = await Promise.all([
      this.students.count(),

      this.students.count({
        where: {
          isActive: true,
        },
      }),

      this.students.count({
        where: {
          isActive: false,
        },
      }),
    ]);

    return {
      totalStudents,
      activeStudents,
      inactiveStudents,
    };
  }

  // =====================================
  // ADMISSION OVERVIEW
  // =====================================

  private async getAdmissionStatistics() {
    const rows = await this.admissions
      .createQueryBuilder('application')
      .select('application.status', 'status')
      .addSelect('COUNT(*)', 'total')
      .groupBy('application.status')
      .getRawMany<StatusCount>();

    const counts = this.statusMap(rows);

    const activeAdmissions =
      PENDING_ADMISSION_STATUSES.reduce(
        (total, status) =>
          total + (counts[status] || 0),
        0,
      );

    const totalAdmissions = Object
      .values(counts)
      .reduce(
        (total, count) => total + count,
        0,
      );

    return {
      totalAdmissions,

      activeAdmissions,

      pendingAdmissions: activeAdmissions,

      approvedAdmissions:
        counts['APPROVED'] || 0,

      enrolledAdmissions:
        counts['ENROLLED'] || 0,

      rejectedAdmissions:
        counts['REJECTED'] || 0,

      statusBreakdown: counts,
    };
  }

  // =====================================
  // COURSE & ENROLLMENT OVERVIEW
  // =====================================

  private async getCourseStatistics() {
    const [
      totalCourses,
      activeCourses,
      inactiveCourses,
      enrollmentRows,
      monthlyConfirmedEnrollments,
    ] = await Promise.all([
      this.courses.count(),

      this.courses.count({
        where: {
          status: CourseStatus.ACTIVE,
        },
      }),

      this.courses.count({
        where: {
          status: CourseStatus.INACTIVE,
        },
      }),

      this.enrollments
        .createQueryBuilder('enrollment')
        .select('enrollment.status', 'status')
        .addSelect('COUNT(*)', 'total')
        .groupBy('enrollment.status')
        .getRawMany<StatusCount>(),

      this.enrollments
        .createQueryBuilder('enrollment')
        .where(
          'enrollment.status IN (:...statuses)',
          {
            statuses: CONFIRMED_STATUSES,
          },
        )
        .andWhere(
          'enrollment.enrolledOn BETWEEN :start AND :end',
          {
            start: this.getMonthStart(),
            end: this.getToday(),
          },
        )
        .getCount(),
    ]);

    const counts =
      this.statusMap(enrollmentRows);

    const totalEnrollments = Object
      .values(counts)
      .reduce(
        (total, count) => total + count,
        0,
      );

    const totalCoursesSold =
      CONFIRMED_STATUSES.reduce(
        (total, status) =>
          total + (counts[status] || 0),
        0,
      );

    return {
      totalCourses,
      activeCourses,
      inactiveCourses,

      totalEnrollments,
      totalCoursesSold,

      monthlyCoursesSold:
        monthlyConfirmedEnrollments,

      pendingEnrollments:
        counts[EnrollmentStatus.PENDING] || 0,

      activeEnrollments:
        counts[EnrollmentStatus.ACTIVE] || 0,

      onHoldEnrollments:
        counts[EnrollmentStatus.ON_HOLD] || 0,

      completedEnrollments:
        counts[EnrollmentStatus.COMPLETED] || 0,

      cancelledEnrollments:
        counts[EnrollmentStatus.CANCELLED] || 0,

      withdrawnEnrollments:
        counts[EnrollmentStatus.WITHDRAWN] || 0,

      transferredEnrollments:
        counts[EnrollmentStatus.TRANSFERRED] || 0,

      statusBreakdown: counts,
    };
  }

  // =====================================
  // COURSE-WISE PERFORMANCE
  // =====================================

  private async getCoursePerformance() {
    const rows = await this.dataSource.query(
      `
      SELECT
        course.id,
        course.code,
        course.name,
        course.status,
        course."standardFee"::text
          AS "standardFee",

        COUNT(enrollment.id)::int
          AS "totalEnrollments",

        COUNT(enrollment.id) FILTER (
          WHERE enrollment.status::text =
          ANY($1::text[])
        )::int AS "coursesSold",

        COUNT(enrollment.id) FILTER (
          WHERE enrollment.status::text =
          ANY($1::text[])
          AND enrollment."enrolledOn"
          BETWEEN $2::date AND $3::date
        )::int AS "monthlyCoursesSold",

        COUNT(enrollment.id) FILTER (
          WHERE enrollment.status::text = $4
        )::int AS "pendingEnrollments",

        COALESCE(
          SUM(enrollment."feeAtEnrollment") FILTER (
            WHERE enrollment.status::text =
            ANY($1::text[])
          ),
          0
        )::numeric(24,2)::text
          AS "enrollmentValue"

      FROM academy_courses AS course

      LEFT JOIN course_enrollments AS enrollment
        ON enrollment.course_id = course.id

      GROUP BY course.id

      ORDER BY "coursesSold" DESC, course.name ASC
      `,
      [
        CONFIRMED_STATUSES,
        this.getMonthStart(),
        this.getToday(),
        EnrollmentStatus.PENDING,
      ],
    );

    return rows;
  }

  // =====================================
  // BATCH OVERVIEW
  // =====================================

  private async getBatchStatistics() {
    const rows = await this.batches
      .createQueryBuilder('batch')
      .select('batch.status', 'status')
      .addSelect('COUNT(*)', 'total')
      .groupBy('batch.status')
      .getRawMany<StatusCount>();

    const counts = this.statusMap(rows);

    return {
      totalBatches: Object
        .values(counts)
        .reduce(
          (total, count) => total + count,
          0,
        ),

      activeBatches:
        counts[BatchStatus.RUNNING] || 0,

      runningBatches:
        counts[BatchStatus.RUNNING] || 0,

      plannedBatches:
        counts[BatchStatus.PLANNED] || 0,

      completedBatches:
        counts[BatchStatus.COMPLETED] || 0,

      cancelledBatches:
        counts[BatchStatus.CANCELLED] || 0,

      statusBreakdown: counts,
    };
  }

  // =====================================
  // BATCH CAPACITY & AVAILABLE SEATS
  // =====================================

  private async getBatchOverview() {
    const rows = await this.dataSource.query(
      `
      SELECT
        batch.id,
        batch."batchCode",
        batch.title,
        batch.status,
        batch."startDate",
        batch."endDate",
        batch.schedule,
        batch.capacity,

        course.id AS "courseId",
        course.name AS "courseName",
        course.code AS "courseCode",

        COUNT(enrollment.id)::int
          AS "totalEnrollments",

        COUNT(enrollment.id) FILTER (
          WHERE enrollment.status::text =
          ANY($1::text[])
        )::int AS "occupiedSeats",

        COUNT(enrollment.id) FILTER (
          WHERE enrollment.status::text = $2
        )::int AS "activeStudents",

        COUNT(enrollment.id) FILTER (
          WHERE enrollment.status::text = $3
        )::int AS "pendingStudents",

        COUNT(enrollment.id) FILTER (
          WHERE enrollment.status::text = $4
        )::int AS "onHoldStudents"

      FROM academy_batches AS batch

      INNER JOIN academy_courses AS course
        ON course.id = batch.course_id

      LEFT JOIN course_enrollments AS enrollment
        ON enrollment.batch_id = batch.id

      WHERE batch.status::text =
        ANY($5::text[])

      GROUP BY batch.id, course.id

      ORDER BY
        CASE
          WHEN batch.status::text = $6
          THEN 0
          ELSE 1
        END,

        batch."startDate" ASC NULLS LAST,
        batch."batchCode" ASC
      `,
      [
        OCCUPYING_STATUSES,
        EnrollmentStatus.ACTIVE,
        EnrollmentStatus.PENDING,
        EnrollmentStatus.ON_HOLD,
        [
          BatchStatus.RUNNING,
          BatchStatus.PLANNED,
        ],
        BatchStatus.RUNNING,
      ],
    ) as Array<{
      id: string;
      batchCode: string;
      title: string | null;
      status: string;
      startDate: string | null;
      endDate: string | null;
      schedule: string | null;
      capacity: number | null;
      courseId: string;
      courseName: string;
      courseCode: string;
      totalEnrollments: number;
      occupiedSeats: number;
      activeStudents: number;
      pendingStudents: number;
      onHoldStudents: number;
    }>;

    return rows.map((batch) => {
      const availableSeats =
        batch.capacity === null
          ? null
          : Math.max(
              batch.capacity -
                batch.occupiedSeats,
              0,
            );

      const occupancyPercentage =
        batch.capacity !== null &&
        batch.capacity > 0
          ? Math.round(
              (
                batch.occupiedSeats /
                batch.capacity
              ) * 10000,
            ) / 100
          : null;

      return {
        ...batch,

        availableSeats,

        occupancyPercentage,

        isFull:
          batch.capacity !== null &&
          batch.occupiedSeats >=
            batch.capacity,
      };
    });
  }

  // =====================================
  // COMPLETE FINANCE OVERVIEW
  // =====================================

  private async getFinanceStatistics() {
    const today = this.getToday();

    const monthStart =
      this.getMonthStart();

    const [accountRows, collectionRows] =
      await Promise.all([
        this.dataSource.query(
          `
          WITH transaction_totals AS (
            SELECT
              account_id,

              COALESCE(
                SUM(amount) FILTER (
                  WHERE type = $1
                ),
                0
              ) AS total_paid,

              COALESCE(
                SUM(amount) FILTER (
                  WHERE type = $2
                ),
                0
              ) AS total_refunded

            FROM student_fee_transactions

            WHERE status = $3

            GROUP BY account_id
          ),

          account_summary AS (
            SELECT
              account."courseFee" AS course_fee,

              account."discountAmount"
                AS discount_amount,

              account."courseFee"
                - account."discountAmount"
                AS net_payable,

              COALESCE(
                transactions.total_paid,
                0
              ) AS total_paid,

              COALESCE(
                transactions.total_refunded,
                0
              ) AS total_refunded

            FROM student_fee_accounts AS account

            LEFT JOIN transaction_totals
              AS transactions

            ON transactions.account_id = account.id
          )

          SELECT
            COUNT(*)::int
              AS "totalFeeAccounts",

            COALESCE(
              SUM(course_fee), 0
            )::numeric(24,2)::text
              AS "totalCourseFee",

            COALESCE(
              SUM(discount_amount), 0
            )::numeric(24,2)::text
              AS "totalDiscount",

            COALESCE(
              SUM(net_payable), 0
            )::numeric(24,2)::text
              AS "netPayable",

            COALESCE(
              SUM(total_paid), 0
            )::numeric(24,2)::text
              AS "totalCollection",

            COALESCE(
              SUM(total_refunded), 0
            )::numeric(24,2)::text
              AS "totalRefund",

            COALESCE(
              SUM(total_paid - total_refunded),
              0
            )::numeric(24,2)::text
              AS "netCollection",

            COALESCE(
              SUM(
                GREATEST(
                  net_payable
                  - total_paid
                  + total_refunded,
                  0
                )
              ),
              0
            )::numeric(24,2)::text
              AS "outstandingFees",

            COALESCE(
              SUM(
                GREATEST(
                  total_paid
                  - total_refunded
                  - net_payable,
                  0
                )
              ),
              0
            )::numeric(24,2)::text
              AS "creditBalance",

            COUNT(*) FILTER (
              WHERE net_payable >
                total_paid - total_refunded
            )::int AS "accountsWithDue"

          FROM account_summary
          `,
          [
            FeeTransactionType.PAYMENT,
            FeeTransactionType.REFUND,
            FeeTransactionStatus.POSTED,
          ],
        ),

        this.dataSource.query(
          `
          SELECT
            COALESCE(
              SUM(amount) FILTER (
                WHERE type = $1
                AND "transactionDate" = $4::date
              ),
              0
            )::numeric(24,2)::text
              AS "todayCollection",

            COALESCE(
              SUM(amount) FILTER (
                WHERE type = $2
                AND "transactionDate" = $4::date
              ),
              0
            )::numeric(24,2)::text
              AS "todayRefund",

            COALESCE(
              SUM(amount) FILTER (
                WHERE type = $1
                AND "transactionDate"
                BETWEEN $5::date AND $4::date
              ),
              0
            )::numeric(24,2)::text
              AS "monthlyCollection",

            COALESCE(
              SUM(amount) FILTER (
                WHERE type = $2
                AND "transactionDate"
                BETWEEN $5::date AND $4::date
              ),
              0
            )::numeric(24,2)::text
              AS "monthlyRefund"

          FROM student_fee_transactions

          WHERE status = $3
          `,
          [
            FeeTransactionType.PAYMENT,
            FeeTransactionType.REFUND,
            FeeTransactionStatus.POSTED,
            today,
            monthStart,
          ],
        ),
      ]);

    return {
      ...accountRows[0],
      ...collectionRows[0],
    };
  }

  // =====================================
  // MONTHLY COLLECTION TREND
  // =====================================

  private async getCollectionTrend() {
    return this.dataSource.query(
      `
      WITH months AS (
        SELECT generate_series(
          date_trunc('month', $4::date::timestamp)
            - INTERVAL '5 months',

          date_trunc('month', $4::date::timestamp),

          INTERVAL '1 month'
        ) AS month_start
      )

      SELECT
        TO_CHAR(
          months.month_start,
          'YYYY-MM'
        ) AS month,

        COALESCE(
          SUM(transaction.amount) FILTER (
            WHERE transaction.type = $1
          ),
          0
        )::numeric(24,2)::text
          AS collection,

        COALESCE(
          SUM(transaction.amount) FILTER (
            WHERE transaction.type = $2
          ),
          0
        )::numeric(24,2)::text
          AS refund,

        COALESCE(
          SUM(
            CASE
              WHEN transaction.type = $1
                THEN transaction.amount
              WHEN transaction.type = $2
                THEN -transaction.amount
              ELSE 0
            END
          ),
          0
        )::numeric(24,2)::text
          AS "netCollection"

      FROM months

      LEFT JOIN student_fee_transactions
        AS transaction

        ON transaction."transactionDate"
          >= months.month_start

        AND transaction."transactionDate"
          < months.month_start
            + INTERVAL '1 month'

        AND transaction."transactionDate"
          <= $4::date

        AND transaction.status = $3

      GROUP BY months.month_start

      ORDER BY months.month_start ASC
      `,
      [
        FeeTransactionType.PAYMENT,
        FeeTransactionType.REFUND,
        FeeTransactionStatus.POSTED,
        this.getToday(),
      ],
    );
  }

  // =====================================
  // ACADEMIC STATISTICS
  // =====================================

  private async getAcademicStatistics() {
    const today = this.getToday();

    const [
      rows,
      todayClasses,
      upcomingClasses,
      overdueClasses,
    ] = await Promise.all([
      this.sessions
        .createQueryBuilder('session')
        .select('session.status', 'status')
        .addSelect('COUNT(*)', 'total')
        .groupBy('session.status')
        .getRawMany<StatusCount>(),

      this.sessions.count({
        where: {
          sessionDate: today,

          status: In([
            AttendanceSessionStatus.SCHEDULED,
            AttendanceSessionStatus.COMPLETED,
          ]),
        },
      }),

      this.sessions.count({
        where: {
          status:
            AttendanceSessionStatus.SCHEDULED,

          sessionDate:
            MoreThanOrEqual(today),
        },
      }),

      this.sessions
        .createQueryBuilder('session')
        .where(
          'session.status = :status',
          {
            status:
              AttendanceSessionStatus.SCHEDULED,
          },
        )
        .andWhere(
          'session.sessionDate < :today',
          {
            today,
          },
        )
        .getCount(),
    ]);

    const counts = this.statusMap(rows);

    return {
      totalClasses: Object
        .values(counts)
        .reduce(
          (total, count) => total + count,
          0,
        ),

      todayClasses,
      upcomingClasses,
      overdueClasses,

      scheduledClasses:
        counts[
          AttendanceSessionStatus.SCHEDULED
        ] || 0,

      completedClasses:
        counts[
          AttendanceSessionStatus.COMPLETED
        ] || 0,

      cancelledClasses:
        counts[
          AttendanceSessionStatus.CANCELLED
        ] || 0,
    };
  }

  // =====================================
  // ATTENDANCE STATISTICS
  // =====================================

  private async getAttendanceStatistics() {
    const rows = await this.attendanceRecords
      .createQueryBuilder('record')

      .innerJoin(
        'record.session',
        'session',
      )

      .select('record.status', 'status')

      .addSelect('COUNT(*)', 'total')

      .where(
        'session.status != :cancelled',
        {
          cancelled:
            AttendanceSessionStatus.CANCELLED,
        },
      )

      .groupBy('record.status')

      .getRawMany<StatusCount>();

    const counts = this.statusMap(rows);

    const present =
      counts[AttendanceStatus.PRESENT] || 0;

    const absent =
      counts[AttendanceStatus.ABSENT] || 0;

    const late =
      counts[AttendanceStatus.LATE] || 0;

    const excused =
      counts[AttendanceStatus.EXCUSED] || 0;

    const countedClasses =
      present + absent + late;

    const attendedClasses =
      present + late;

    const attendancePercentage =
      countedClasses > 0
        ? Math.round(
            (
              attendedClasses /
              countedClasses
            ) * 10000,
          ) / 100
        : null;

    return {
      present,
      absent,
      late,
      excused,

      totalMarked:
        present + absent + late + excused,

      countedClasses,
      attendedClasses,
      attendancePercentage,
    };
  }

  // =====================================
  // RECENT APPLICATIONS
  // =====================================

  private async getRecentApplications() {
    const applications =
      await this.admissions.find({
        select: {
          id: true,
          applicationId: true,
          fullName: true,
          preferredCourse: true,
          status: true,
          createdAt: true,
        },

        order: {
          createdAt: 'DESC',
          id: 'DESC',
        },

        take: 5,
      });

    return applications.map(
      (application) => ({
        id: application.id,

        applicationId:
          application.applicationId,

        fullName:
          application.fullName,

        preferredCourse:
          application.preferredCourse,

        status:
          application.status,

        createdAt:
          application.createdAt,
      }),
    );
  }

  // =====================================
  // UPCOMING CLASSES
  // =====================================

  private async getUpcomingClasses() {
    const today = this.getToday();

    const sessions = await this.sessions.find({
      where: {
        status:
          AttendanceSessionStatus.SCHEDULED,

        sessionDate:
          MoreThanOrEqual(today),
      },

      relations: {
        batch: {
          course: true,
        },
      },

      order: {
        sessionDate: 'ASC',
        startTime: 'ASC',
        id: 'ASC',
      },

      take: 5,
    });

    return sessions.map(
      (session) => ({
        id: session.id,

        topic: session.topic,

        sessionDate:
          session.sessionDate,

        startTime:
          session.startTime,

        endTime:
          session.endTime,

        status:
          session.status,

        batch: {
          id: session.batch.id,

          batchCode:
            session.batch.batchCode,

          title:
            session.batch.title,
        },

        course: {
          id: session.batch.course.id,

          name:
            session.batch.course.name,

          code:
            session.batch.course.code,
        },
      }),
    );
  }

  // =====================================
  // RECENT FINANCIAL TRANSACTIONS
  // =====================================

  private async getRecentTransactions() {
    return this.dataSource.query(
      `
      SELECT
        transaction.id,
        transaction.type,
        transaction.amount::text AS amount,
        transaction.method,
        transaction."transactionDate",
        transaction.status,

        course.name AS "courseName",

        batch."batchCode",

        enrollment.student_id AS "studentId"

      FROM student_fee_transactions AS transaction

      INNER JOIN student_fee_accounts AS account
        ON account.id = transaction.account_id

      INNER JOIN course_enrollments AS enrollment
        ON enrollment.id = account.enrollment_id

      INNER JOIN academy_courses AS course
        ON course.id = enrollment.course_id

      INNER JOIN academy_batches AS batch
        ON batch.id = enrollment.batch_id

      WHERE transaction.status = $1

      ORDER BY
        transaction."transactionDate" DESC,
        transaction."createdAt" DESC,
        transaction.id DESC

      LIMIT 5
      `,
      [
        FeeTransactionStatus.POSTED,
      ],
    );
  }

    // =====================================
  // PENDING ADMISSION ALERT DETAILS
  // =====================================

  async getPendingAdmissionDetails() {
    const applications = await this.admissions.find({
      where: {
        status: In(PENDING_ADMISSION_STATUSES),
      },

      select: {
        id: true,
        applicationId: true,
        fullName: true,
        preferredCourse: true,
        status: true,
        createdAt: true,
      },

      order: {
        createdAt: 'DESC',
        id: 'DESC',
      },
    });

    return {
      total: applications.length,

      items: applications.map((application) => ({
        id: application.id,

        applicationId:
          application.applicationId,

        fullName:
          application.fullName,

        preferredCourse:
          application.preferredCourse,

        status:
          application.status,

        createdAt:
          application.createdAt,
      })),
    };
  }

  // =====================================
  // OUTSTANDING FEE ALERT DETAILS
  // =====================================

  async getAccountsWithDueDetails() {
    const rows = await this.dataSource.query(
      `
      WITH transaction_totals AS (
        SELECT
          account_id,

          COALESCE(
            SUM(amount) FILTER (
              WHERE type = $1
            ),
            0
          ) AS total_paid,

          COALESCE(
            SUM(amount) FILTER (
              WHERE type = $2
            ),
            0
          ) AS total_refunded

        FROM student_fee_transactions

        WHERE status = $3

        GROUP BY account_id
      ),

      account_summary AS (
        SELECT
          account.id AS "accountId",

          enrollment.id AS "enrollmentId",

          student.id AS "studentUuid",

          student."studentId",

          student."fullName",

          course.name AS "courseName",

          course.code AS "courseCode",

          batch."batchCode",

          enrollment.status::text
            AS "enrollmentStatus",

          account."courseFee"
            AS "courseFee",

          account."discountAmount"
            AS "discountAmount",

          account."courseFee"
            - account."discountAmount"
            AS "netPayable",

          COALESCE(
            transactions.total_paid,
            0
          ) AS "totalPaid",

          COALESCE(
            transactions.total_refunded,
            0
          ) AS "totalRefunded",

          COALESCE(
            transactions.total_paid,
            0
          )
          -
          COALESCE(
            transactions.total_refunded,
            0
          ) AS "netPaid"

        FROM student_fee_accounts AS account

        INNER JOIN course_enrollments AS enrollment
          ON enrollment.id = account.enrollment_id

        INNER JOIN students AS student
          ON student.id = enrollment.student_id

        INNER JOIN academy_courses AS course
          ON course.id = enrollment.course_id

        INNER JOIN academy_batches AS batch
          ON batch.id = enrollment.batch_id

        LEFT JOIN transaction_totals AS transactions
          ON transactions.account_id = account.id
      ),

      due_accounts AS (
        SELECT
          *,

          GREATEST(
            "netPayable" - "netPaid",
            0
          ) AS "outstandingFees"

        FROM account_summary

        WHERE "netPayable" > "netPaid"
      )

      SELECT
        "accountId",
        "enrollmentId",
        "studentUuid",
        "studentId",
        "fullName",
        "courseName",
        "courseCode",
        "batchCode",
        "enrollmentStatus",

        "courseFee"::numeric(24,2)::text
          AS "courseFee",

        "discountAmount"::numeric(24,2)::text
          AS "discountAmount",

        "netPayable"::numeric(24,2)::text
          AS "netPayable",

        "totalPaid"::numeric(24,2)::text
          AS "totalPaid",

        "totalRefunded"::numeric(24,2)::text
          AS "totalRefunded",

        "netPaid"::numeric(24,2)::text
          AS "netPaid",

        "outstandingFees"::numeric(24,2)::text
          AS "outstandingFees",

        SUM("outstandingFees") OVER ()
          ::numeric(24,2)::text
          AS "totalOutstandingFees"

      FROM due_accounts

      ORDER BY
        due_accounts."outstandingFees" DESC,
        due_accounts."fullName" ASC,
        due_accounts."accountId" ASC
      `,
      [
        FeeTransactionType.PAYMENT,
        FeeTransactionType.REFUND,
        FeeTransactionStatus.POSTED,
      ],
    );

    return {
      total: rows.length,

      totalOutstandingFees:
        rows[0]?.totalOutstandingFees ?? '0.00',

      items: rows.map(
        ({ totalOutstandingFees, ...item }) =>
          item,
      ),
    };
  }

  // =====================================
  // COMPLETE DASHBOARD OVERVIEW
  // =====================================

  async getOverview() {
    const [
      studentStatistics,
      admissionStatistics,
      courseStatistics,
      batchStatistics,
      batchOverview,
      coursePerformance,
      financeStatistics,
      collectionTrend,
      academicStatistics,
      attendanceStatistics,
      recentApplications,
      upcomingClasses,
      recentTransactions,
    ] = await Promise.all([
      this.getStudentStatistics(),

      this.getAdmissionStatistics(),

      this.getCourseStatistics(),

      this.getBatchStatistics(),

      this.getBatchOverview(),

      this.getCoursePerformance(),

      this.getFinanceStatistics(),

      this.getCollectionTrend(),

      this.getAcademicStatistics(),

      this.getAttendanceStatistics(),

      this.getRecentApplications(),

      this.getUpcomingClasses(),

      this.getRecentTransactions(),
    ]);

    // =====================================
    // SEAT SUMMARY
    // =====================================

    const batchesWithCapacity =
      batchOverview.filter(
        (batch) =>
          batch.capacity !== null,
      );

    const totalCapacity =
      batchesWithCapacity.reduce(
        (total, batch) =>
          total + (batch.capacity ?? 0),
        0,
      );

    const occupiedSeats =
      batchesWithCapacity.reduce(
        (total, batch) =>
          total + batch.occupiedSeats,
        0,
      );

    const availableSeats =
      batchesWithCapacity.reduce(
        (total, batch) =>
          total +
          (batch.availableSeats ?? 0),
        0,
      );

    const seatStatistics = {
      totalCapacity,
      occupiedSeats,
      availableSeats,

      totalOccupiedSeats:
        batchOverview.reduce(
          (total, batch) =>
            total + batch.occupiedSeats,
          0,
        ),

      batchesWithoutCapacity:
        batchOverview.length -
        batchesWithCapacity.length,

      occupancyPercentage:
        totalCapacity > 0
          ? Math.round(
              (
                occupiedSeats /
                totalCapacity
              ) * 10000,
            ) / 100
          : null,
    };

    // =====================================
    // DASHBOARD ALERTS
    // =====================================

    const lowSeatBatches =
      batchOverview.filter(
        (batch) =>
          batch.availableSeats !== null &&
          batch.availableSeats > 0 &&
          batch.availableSeats <= 5,
      );

    const fullBatches =
      batchOverview.filter(
        (batch) => batch.isFull,
      );

    const alerts = {
      pendingAdmissions:
        admissionStatistics.pendingAdmissions,

      lowSeatBatches,

      fullBatches,

      batchesWithoutCapacity:
        seatStatistics.batchesWithoutCapacity,

      overdueClasses:
        academicStatistics.overdueClasses,

      accountsWithDue:
        financeStatistics.accountsWithDue,

      outstandingFees:
        financeStatistics.outstandingFees,
    };

    // =====================================
    // FINAL RESPONSE
    // =====================================

    return {
      // Existing dashboard compatibility

      metrics: {
        ...studentStatistics,

        activeAdmissions:
          admissionStatistics.activeAdmissions,

        activeBatches:
          batchStatistics.activeBatches,

        outstandingFees:
          financeStatistics.outstandingFees,

        totalAdmissions:
          admissionStatistics.totalAdmissions,

        totalCourses:
          courseStatistics.totalCourses,

        totalCoursesSold:
          courseStatistics.totalCoursesSold,

        monthlyCoursesSold:
          courseStatistics.monthlyCoursesSold,

        totalBatches:
          batchStatistics.totalBatches,

        plannedBatches:
          batchStatistics.plannedBatches,

        availableSeats:
          seatStatistics.availableSeats,

        totalCollection:
          financeStatistics.totalCollection,

        netCollection:
          financeStatistics.netCollection,

        todayCollection:
          financeStatistics.todayCollection,

        monthlyCollection:
          financeStatistics.monthlyCollection,

        attendancePercentage:
          attendanceStatistics.attendancePercentage,
      },

      // Detailed dashboard sections

      studentStatistics,

      admissionStatistics,

      courseStatistics,

      coursePerformance,

      batchStatistics,

      batchOverview,

      seatStatistics,

      financeStatistics,

      collectionTrend,

      academicStatistics,

      attendanceStatistics,

      recentApplications,

      upcomingClasses,

      recentTransactions,

      alerts,

      lastUpdated:
        new Date().toISOString(),
    };
  }
}