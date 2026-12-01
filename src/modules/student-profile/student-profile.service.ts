import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';

import { Repository } from 'typeorm';

// =====================================
// EXISTING ENTITY
// =====================================

import { Student } from '../student/entities/student.entity';

// =====================================
// EXISTING SERVICES
// =====================================

import { StudentService } from '../student/student.service';

import { CourseService } from '../course/course.service';

import { AttendanceService } from '../attendance/attendance.service';

import { AcademicService } from '../academic/academic.service';

import { FinanceService } from '../finance/finance.service';

import { StudentLifecycleService } from '../student-lifecycle/student-lifecycle.service';

// =====================================
// DTO
// =====================================

import { StudentProfileQueryDto } from './dto/student-profile-query.dto';

// =====================================
// STUDENT 360 PROFILE SERVICE
// =====================================

@Injectable()
export class StudentProfileService {
  constructor(
    @InjectRepository(Student)
    private readonly studentRepository:
      Repository<Student>,

    private readonly studentService:
      StudentService,

    private readonly courseService:
      CourseService,

    private readonly attendanceService:
      AttendanceService,

    private readonly academicService:
      AcademicService,

    private readonly financeService:
      FinanceService,

    private readonly lifecycleService:
      StudentLifecycleService,
  ) {}

  // =====================================
  // ESCAPE SEARCH WILDCARDS
  // =====================================

  private escapeSearch(value: string): string {
    return value.replace(
      /[\\%_]/g,
      '\\$&',
    );
  }

  // =====================================
  // STUDENT SEARCH
  // =====================================

  async searchStudents(
    query: StudentProfileQueryDto,
  ) {
    const keyword = query.search?.trim();

    if (!keyword || keyword.length < 2) {
      throw new BadRequestException(
        'Enter at least 2 characters to search',
      );
    }

    const page = query.page ?? 1;

    const limit = query.limit ?? 10;

    const search =
      `%${this.escapeSearch(keyword)}%`;

    const normalizedPhone =
      keyword.replace(/[\s()-]/g, '');

    const phoneSearch =
      /^[+\d]+$/.test(normalizedPhone)
        ? `%${this.escapeSearch(normalizedPhone)}%`
        : search;

    const builder = this.studentRepository
      .createQueryBuilder('student')
      .select([
        'student.id',
        'student.studentId',
        'student.fullName',
        'student.phone',
        'student.alternatePhone',
        'student.email',
        'student.photo',
        'student.isActive',
        'student.createdAt',
      ])
      .where(
        `(
          student.studentId ILIKE :search
          OR student.fullName ILIKE :search
          OR student.phone ILIKE :phoneSearch
          OR student.alternatePhone ILIKE :phoneSearch
          OR student.email ILIKE :search
          OR CAST(student.id AS TEXT) ILIKE :search
        )`,
        {
          search,
          phoneSearch,
        },
      );

    const [students, total] = await builder
      .orderBy('student.fullName', 'ASC')
      .addOrderBy('student.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      search: keyword,

      data: students,

      pagination: {
        page,

        limit,

        total,

        totalPages:
          Math.ceil(total / limit),
      },
    };
  }

  // =====================================
  // ALL STUDENT ENROLLMENTS
  // =====================================

  private async getAllEnrollments(
    studentId: string,
  ) {
    const limit = 100;

    const firstPage =
      await this.courseService.listEnrollments({
        studentId,
        page: 1,
        limit,
      });

    const enrollments = [
      ...firstPage.data,
    ];

    const totalPages =
      firstPage.pagination.totalPages;

    for (
      let page = 2;
      page <= totalPages;
      page++
    ) {
      const result =
        await this.courseService.listEnrollments({
          studentId,
          page,
          limit,
        });

      enrollments.push(
        ...result.data,
      );
    }

    const uniqueEnrollments =
      Array.from(
        new Map(
          enrollments.map(
            (enrollment) => [
              enrollment.id,
              enrollment,
            ],
          ),
        ).values(),
      );

    return uniqueEnrollments;
  }

  // =====================================
  // ENROLLMENT DETAILS & HISTORY
  // =====================================

  private async getEnrollmentDetails(
    studentId: string,
  ) {
    const enrollments =
      await this.getAllEnrollments(
        studentId,
      );

    const details: Array<
      Omit<
        (typeof enrollments)[number],
        'student'
      > & {
        history: Awaited<
          ReturnType<
            CourseService['enrollmentHistory']
          >
        >;
      }
    > = [];

    // Process in groups to avoid
    // excessive concurrent DB queries.

    const batchSize = 5;

    for (
      let index = 0;
      index < enrollments.length;
      index += batchSize
    ) {
      const group = enrollments.slice(
        index,
        index + batchSize,
      );

      const result = await Promise.all(
        group.map(async (enrollment) => {
          const history =
            await this.courseService
              .enrollmentHistory(
                enrollment.id,
              );

          const {
            student: _student,
            ...enrollmentData
          } = enrollment;

          return {
            ...enrollmentData,

            history,
          };
        }),
      );

      details.push(...result);
    }

    return details;
  }

  // =====================================
  // COMPLETE STUDENT 360 PROFILE
  // =====================================

  async getCompleteProfile(
    studentId: string,
  ) {
    // Verify student existence first.
    // Existing service returns 404
    // if the student does not exist.

    const baseProfile =
      await this.studentService.findOne(
        studentId,
      );

    // =====================================
    // FETCH ALL RELATED INFORMATION
    // =====================================

    const [
      enrollments,

      attendance,

      academic,

      finance,

      lifecycle,
    ] = await Promise.all([
      this.getEnrollmentDetails(
        studentId,
      ),

      this.attendanceService.getStudentReport(
        studentId,
        {},
      ),

      this.academicService.getStudentReport(
        studentId,
        {},
      ),

      this.financeService.getStudentReport(
        studentId,
      ),

      this.lifecycleService.getStudentLifecycle(
        studentId,
      ),
    ]);

    // =====================================
    // STUDENT ACTIVITY TIMELINE
    // =====================================

    const activities = [
      ...baseProfile.activities,
    ].sort((a, b) => {
      const dateDifference =
        new Date(b.createdAt).getTime() -
        new Date(a.createdAt).getTime();

      return (
        dateDifference ||
        b.id.localeCompare(a.id)
      );
    });

    // =====================================
    // PROFILE SUMMARY
    // =====================================

    const summary = {
      totalApplications:
        baseProfile.applications.length,

      totalEducationRecords:
        baseProfile.educations.length,

      totalDocuments:
        baseProfile.documents.length,

      totalEnrollments:
        lifecycle.summary.totalEnrollments,

      activeEnrollments:
        lifecycle.summary.activeEnrollments,

      completedEnrollments:
        lifecycle.summary.completedEnrollments,

      passedCourses:
        lifecycle.summary.passedCourses,

      failedCourses:
        lifecycle.summary.failedCourses,

      notEvaluatedCourses:
        lifecycle.summary.notEvaluatedCourses,

      attendancePercentage:
        attendance.summary.attendancePercentage,

      academicPercentage:
        academic.summary.percentage,

      totalMarkedClasses:
        attendance.summary.totalMarked,

      totalFeeAccounts:
        finance.configuredAccounts,

      unconfiguredFeeAccounts:
        Math.max(
          0,
          finance.totalEnrollments -
            finance.configuredAccounts,
        ),

      courseFee:
        finance.summary.courseFee,

      discountAmount:
        finance.summary.discountAmount,

      netPayable:
        finance.summary.netPayable,

      totalPaid:
        finance.summary.totalPaid,

      totalRefunded:
        finance.summary.totalRefunded,

      netPaid:
        finance.summary.netPaid,

      outstandingDue:
        finance.summary.outstandingDue,

      creditBalance:
        finance.summary.creditBalance,

      certificateEligibleCourses:
        lifecycle.summary
          .certificateEligibleCourses,

      issuedCertificates:
        lifecycle.summary.issuedCertificates,

      totalEmploymentRecords:
        lifecycle.summary
          .totalEmploymentRecords,

      activeEmployments:
        lifecycle.summary.activeEmployments,

      totalBusinesses:
        lifecycle.summary.totalBusinesses,

      activeBusinesses:
        lifecycle.summary.activeBusinesses,

      pendingFollowUps:
        lifecycle.summary.pendingFollowUps,

      overdueFollowUps:
        lifecycle.summary.overdueFollowUps,

      careerStatus:
        lifecycle.summary.careerStatus,

      totalActivities:
        activities.length,
    };

    // =====================================
    // COMPLETE STRUCTURED RESPONSE
    // =====================================

    return {
      generatedAt:
        new Date().toISOString(),

      summary,

      // Personal Information

      student:
        baseProfile.student,

      // Admission Information

      admissions:
        baseProfile.applications,

      // Educational Background

      educations:
        baseProfile.educations,

      // Submitted Documents

      documents:
        baseProfile.documents,

      // Course & Batch Information

      enrollments,

      // Attendance Report

      attendance,

      // Academic Assessment Report

      academic,

      // Final Examination & Retakes

      finalExaminations:
        lifecycle.academics,

      // Complete Finance Report

      finance,

      // Certificate History

      certificates:
        lifecycle.certificates,

      // Employment History

      employment:
        lifecycle.employment,

      // Business & Support History

      businesses:
        lifecycle.businesses,

      // Student Follow-up History

      followUps:
        lifecycle.followUps,

      // Complete Activity Timeline

      activities,
    };
  }
}