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
  CourseBatch,
  BatchStatus,
} from '../course/entities/course-batch.entity';

import {
  AttendanceSession,
  AttendanceSessionStatus,
} from '../attendance/entities/attendance-session.entity';

import {
  FeeTransactionStatus,
  FeeTransactionType,
} from '../finance/entities/student-fee-transaction.entity';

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

    @InjectRepository(CourseBatch)
    private readonly batches:
      Repository<CourseBatch>,

    @InjectRepository(AttendanceSession)
    private readonly sessions:
      Repository<AttendanceSession>,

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

  // =====================================
  // TOTAL STUDENTS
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
  // ACTIVE ADMISSIONS
  // =====================================

  private async getActiveAdmissions() {
    return this.admissions.count({
      where: {
        status: In([
          AdmissionStatus.ENQUIRY,
          AdmissionStatus.COUNSELING,
          AdmissionStatus.APPLICATION_SUBMITTED,
          AdmissionStatus.MISSING_INFORMATION,
          AdmissionStatus.ON_HOLD,
        ]),
      },
    });
  }

  // =====================================
  // ACTIVE BATCHES
  // =====================================

  private async getActiveBatches() {
    return this.batches.count({
      where: {
        status: BatchStatus.RUNNING,
      },
    });
  }

  // =====================================
  // OUTSTANDING FEES
  // =====================================

  private async getOutstandingFees():
    Promise<string> {
    // Follow the existing FinanceService logic:
    //
    // Net Payable = Course Fee - Discount
    // Net Paid = Payments - Refunds
    // Outstanding = MAX(Net Payable - Net Paid, 0)
    //
    // Only POSTED transactions are included.
    // Outstanding is calculated per account
    // before calculating the grand total.

    const result = await this.dataSource.query(
      `
      SELECT
        COALESCE(
          SUM(
            GREATEST(
              account."courseFee"
              - account."discountAmount"
              - COALESCE(transaction_totals.net_paid, 0),
              0
            )
          ),
          0
        )::numeric(24, 2)::text
          AS "outstandingFees"

      FROM student_fee_accounts AS account

      LEFT JOIN (
        SELECT
          account_id,

          SUM(
            CASE
              WHEN type = $1 THEN amount
              WHEN type = $2 THEN -amount
              ELSE 0
            END
          ) AS net_paid

        FROM student_fee_transactions

        WHERE status = $3

        GROUP BY account_id

      ) AS transaction_totals

      ON transaction_totals.account_id = account.id
      `,
      [
        FeeTransactionType.PAYMENT,
        FeeTransactionType.REFUND,
        FeeTransactionStatus.POSTED,
      ],
    ) as Array<{
      outstandingFees: string;
    }>;

    return result[0]?.outstandingFees ?? '0.00';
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

        status: application.status,

        createdAt: application.createdAt,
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
  // COMPLETE DASHBOARD OVERVIEW
  // =====================================

  async getOverview() {
    const [
      studentStatistics,
      activeAdmissions,
      activeBatches,
      outstandingFees,
      recentApplications,
      upcomingClasses,
    ] = await Promise.all([
      this.getStudentStatistics(),

      this.getActiveAdmissions(),

      this.getActiveBatches(),

      this.getOutstandingFees(),

      this.getRecentApplications(),

      this.getUpcomingClasses(),
    ]);

    return {
      metrics: {
        totalStudents:
          studentStatistics.totalStudents,

        activeStudents:
          studentStatistics.activeStudents,

        inactiveStudents:
          studentStatistics.inactiveStudents,

        activeAdmissions,

        activeBatches,

        outstandingFees,
      },

      recentApplications,

      upcomingClasses,

      lastUpdated: new Date().toISOString(),
    };
  }
}