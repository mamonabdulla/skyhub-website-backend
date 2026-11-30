import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  DataSource,
  EntityManager,
  EntityTarget,
  ObjectLiteral,
  SelectQueryBuilder,
} from 'typeorm';

import { randomUUID } from 'crypto';

import { Student } from '../student/entities/student.entity';
import { StudentActivity } from '../student/entities/student-activity.entity';
import { User } from '../user/entities/user.entity';

import {
  CourseEnrollment,
} from '../course/entities/course-enrollment.entity';

import {
  CourseFinalResult,
  CourseFinalResultStatus,
} from '../academic/entities/course-final-result.entity';

import {
  StudentCertificate,
  CertificateStatus,
} from './entities/student-certificate.entity';

import {
  StudentEmployment,
  EmploymentStatus,
  EmploymentType,
  EmploymentSource,
} from './entities/student-employment.entity';

import {
  StudentBusiness,
  BusinessStatus,
  BusinessSource,
} from './entities/student-business.entity';

import {
  StudentBusinessSupport,
  BusinessSupportStatus,
} from './entities/student-business-support.entity';

import {
  StudentFollowUp,
  FollowUpStatus,
  FollowUpType,
  FollowUpPriority,
} from './entities/student-follow-up.entity';

import {
  IssueCertificateDto,
  RevokeCertificateDto,
} from './dto/certificate.dto';

import {
  CreateEmploymentDto,
  UpdateEmploymentDto,
  EndEmploymentDto,
} from './dto/employment.dto';

import {
  CreateBusinessDto,
  UpdateBusinessDto,
  UpdateBusinessStatusDto,
  CreateBusinessSupportDto,
  UpdateBusinessSupportDto,
  UpdateBusinessSupportStatusDto,
} from './dto/business.dto';

import {
  CreateFollowUpDto,
  UpdateFollowUpDto,
  CompleteFollowUpDto,
  CancelFollowUpDto,
} from './dto/follow-up.dto';

import {
  LifecycleQueryDto,
  CertificateQueryDto,
  CertificateEligibilityQueryDto,
  EmploymentQueryDto,
  BusinessQueryDto,
  BusinessSupportQueryDto,
  FollowUpQueryDto,
} from './dto/lifecycle-query.dto';

@Injectable()
export class StudentLifecycleService {
  constructor(
    private readonly dataSource: DataSource,
  ) {}

  // =====================================
  // COMMON UTILITIES
  // =====================================

  private today(): string {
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

  private validateDate(
    value: string,
    label: string,
    allowFuture = false,
  ): string {
    if (
      typeof value !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
      throw new BadRequestException(
        `${label} must be a valid YYYY-MM-DD date`,
      );
    }

    const parsed = new Date(
      `${value}T00:00:00.000Z`,
    );

    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== value ||
      value.startsWith('0000-')
    ) {
      throw new BadRequestException(
        `${label} is not a valid calendar date`,
      );
    }

    if (!allowFuture && value > this.today()) {
      throw new BadRequestException(
        `${label} cannot be in the future`,
      );
    }

    return value;
  }

  private validateDateOrder(
    earlier: string,
    later: string,
    message: string,
  ): void {
    if (later < earlier) {
      throw new BadRequestException(message);
    }
  }

  private requiredText(
    value: unknown,
    label: string,
    minimum = 2,
  ): string {
    if (typeof value !== 'string') {
      throw new BadRequestException(
        `${label} is required`,
      );
    }

    const result = value.trim();

    if (result.length < minimum) {
      throw new BadRequestException(
        `${label} must contain at least ${minimum} characters`,
      );
    }

    return result;
  }

  private optionalText(
    value?: string | null,
  ): string | null {
    return value?.trim() || null;
  }

  private async ensureStudent(
    id: string,
    manager = this.dataSource.manager,
    lock = false,
  ): Promise<Student> {
    const student = await manager.findOne(
      Student,
      {
        where: { id },

        ...(lock
          ? {
              lock: {
                mode: 'pessimistic_write' as const,
              },
            }
          : {}),
      },
    );

    if (!student) {
      throw new NotFoundException(
        'Student not found',
      );
    }

    return student;
  }

  private async verifyAssignedUser(
    userId: string | null | undefined,
    manager: EntityManager,
  ): Promise<void> {
    if (!userId) return;

    const user = await manager.findOne(
      User,
      {
        where: { id: userId },
      },
    );

    if (!user) {
      throw new BadRequestException(
        'Assigned user does not exist',
      );
    }
  }

  private async lockRecord<
    T extends ObjectLiteral,
  >(
    manager: EntityManager,
    entity: EntityTarget<T>,
    id: string,
    label: string,
    relations: string[] = [],
  ): Promise<T> {
    const repository =
      manager.getRepository(entity);

    const locked = await repository
      .createQueryBuilder('record')
      .where('record.id = :id', { id })
      .setLock('pessimistic_write')
      .getOne();

    if (!locked) {
      throw new NotFoundException(
        `${label} not found`,
      );
    }

    if (relations.length === 0) {
      return locked;
    }

    const relationOptions: Record<string, any> = {};

for (const relation of relations) {
  const parts = relation.split('.');

  let current = relationOptions;

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];

    if (i === parts.length - 1) {
      if (current[part] === undefined) {
        current[part] = true;
      }
    } else {
      if (
        !current[part] ||
        current[part] === true
      ) {
        current[part] = {};
      }

      current = current[part];
    }
  }
}

const result = await repository.findOne({
  where: { id } as any,
  relations: relationOptions,
});

    if (!result) {
      throw new NotFoundException(
        `${label} not found`,
      );
    }

    return result;
  }

  private async logActivity(
    manager: EntityManager,
    student: Student,
    actorId: string,
    activityType: string,
    description: string,
    metadata: Record<string, any> = {},
  ): Promise<void> {
    const activity = manager.create(
      StudentActivity,
      {
        student,
        application: null,
        activityType,
        description,
        metadata,
        performedBy: {
          id: actorId,
        } as User,
      },
    );

    await manager.save(
      StudentActivity,
      activity,
    );
  }

  private applyDateFilter<
    T extends ObjectLiteral,
  >(
    builder: SelectQueryBuilder<T>,
    field: string,
    query: LifecycleQueryDto,
  ): void {
    const from = query.fromDate
      ? this.validateDate(
          query.fromDate,
          'From date',
          true,
        )
      : null;

    const to = query.toDate
      ? this.validateDate(
          query.toDate,
          'To date',
          true,
        )
      : null;

    if (from && to && from > to) {
      throw new BadRequestException(
        'From date cannot be after to date',
      );
    }

    if (from) {
      builder.andWhere(
        `${field} >= :fromDate`,
        { fromDate: from },
      );
    }

    if (to) {
      builder.andWhere(
        `${field} <= :toDate`,
        { toDate: to },
      );
    }
  }

  private applySearch<
    T extends ObjectLiteral,
  >(
    builder: SelectQueryBuilder<T>,
    search: string | undefined,
    fields: string[],
  ): void {
    if (!search?.trim()) return;

    const condition = fields
      .map(
        (field) =>
          `${field} ILIKE :search`,
      )
      .join(' OR ');

    builder.andWhere(
      `(${condition})`,
      {
        search: `%${search.trim()}%`,
      },
    );
  }

  private async paginate<
    T extends ObjectLiteral,
  >(
    builder: SelectQueryBuilder<T>,
    query: LifecycleQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const [data, total] = await builder
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(
          total / limit,
        ),
      },
    };
  }

  // =====================================
  // CERTIFICATE ELIGIBILITY
  // =====================================

  async getCertificateEligibility(
    enrollmentId: string,
  ) {
    const enrollment =
      await this.dataSource.manager.findOne(
        CourseEnrollment,
        {
          where: {
            id: enrollmentId,
          },
          relations: {
            student: true,
            course: true,
            batch: true,
          },
        },
      );

    if (!enrollment) {
      throw new NotFoundException(
        'Course enrollment not found',
      );
    }

    const finalResult =
      await this.dataSource.manager.findOne(
        CourseFinalResult,
        {
          where: {
            enrollment: {
              id: enrollmentId,
            },
          },
          order: {
            attemptNumber: 'DESC',
          },
        },
      );

    const certificate =
      await this.dataSource.manager.findOne(
        StudentCertificate,
        {
          where: {
            enrollment: {
              id: enrollmentId,
            },
          },
        },
      );

    const reasons: string[] = [];

    if (
      enrollment.status !== 'COMPLETED' ||
      !enrollment.completedOn
    ) {
      reasons.push(
        'Course has not been completed',
      );
    }

    if (
      finalResult?.status !==
      CourseFinalResultStatus.PASSED
    ) {
      reasons.push(
        'Student has not passed the final examination',
      );
    }

    if (certificate) {
      reasons.push(
        'A certificate record already exists for this enrollment',
      );
    }

    return {
      eligible: reasons.length === 0,
      reasons,
      enrollmentId,

      student: {
        id: enrollment.student.id,
        studentId: enrollment.student.studentId,
        fullName: enrollment.student.fullName,
      },

      course: {
        id: enrollment.course.id,
        name: enrollment.course.name,
        code: enrollment.course.code,
      },

      batch: {
        id: enrollment.batch.id,
        batchCode: enrollment.batch.batchCode,
      },

      enrollmentStatus: enrollment.status,

      completedOn: enrollment.completedOn,

      finalResultStatus:
        finalResult?.status ?? 'NOT_EVALUATED',

      finalResult,

      certificate,
    };
  }

  // =====================================
  // CERTIFICATE ELIGIBLE ENROLLMENTS
  // =====================================

  async findEligibleEnrollments(
    query: CertificateEligibilityQueryDto,
  ) {
    const builder = this.dataSource
      .getRepository(CourseEnrollment)
      .createQueryBuilder('enrollment')
      .innerJoinAndSelect(
        'enrollment.student',
        'student',
      )
      .innerJoinAndSelect(
        'enrollment.course',
        'course',
      )
      .innerJoinAndSelect(
        'enrollment.batch',
        'batch',
      )
      .where(
        'enrollment.status = :completed',
        {
          completed: 'COMPLETED',
        },
      )
      .andWhere(
        'enrollment."completedOn" IS NOT NULL',
      )
      .andWhere(`
        EXISTS (
          SELECT 1
          FROM course_final_results fr
          WHERE fr.enrollment_id = enrollment.id
            AND fr.status = 'PASSED'
            AND fr."attemptNumber" = (
              SELECT MAX(latest."attemptNumber")
              FROM course_final_results latest
              WHERE latest.enrollment_id =
                enrollment.id
            )
        )
      `)
      .andWhere(`
        NOT EXISTS (
          SELECT 1
          FROM student_certificates certificate
          WHERE certificate.enrollment_id =
            enrollment.id
        )
      `);

    if (query.studentId) {
      builder.andWhere(
        'student.id = :studentId',
        {
          studentId: query.studentId,
        },
      );
    }

    if (query.courseId) {
      builder.andWhere(
        'course.id = :courseId',
        {
          courseId: query.courseId,
        },
      );
    }

    if (query.batchId) {
      builder.andWhere(
        'batch.id = :batchId',
        {
          batchId: query.batchId,
        },
      );
    }

    this.applySearch(
      builder,
      query.search,
      [
        'student.fullName',
        'student.studentId',
        'student.phone',
        'course.name',
        'batch.batchCode',
      ],
    );

    this.applyDateFilter(
      builder,
      'enrollment.completedOn',
      query,
    );

    builder
      .orderBy(
        'enrollment.completedOn',
        'DESC',
      )
      .addOrderBy(
        'enrollment.id',
        'DESC',
      );

    return this.paginate(builder, query);
  }

  // =====================================
  // CERTIFICATE DIRECTORY
  // =====================================

  async findCertificates(
    query: CertificateQueryDto,
  ) {
    const builder = this.dataSource
      .getRepository(StudentCertificate)
      .createQueryBuilder('certificate')
      .innerJoinAndSelect(
        'certificate.enrollment',
        'enrollment',
      )
      .innerJoinAndSelect(
        'enrollment.student',
        'student',
      )
      .innerJoinAndSelect(
        'enrollment.course',
        'course',
      )
      .innerJoinAndSelect(
        'enrollment.batch',
        'batch',
      )
      .innerJoinAndSelect(
        'certificate.finalResult',
        'finalResult',
      );

    if (query.studentId) {
      builder.andWhere(
        'student.id = :studentId',
        {
          studentId: query.studentId,
        },
      );
    }

    if (query.courseId) {
      builder.andWhere(
        'course.id = :courseId',
        {
          courseId: query.courseId,
        },
      );
    }

    if (query.batchId) {
      builder.andWhere(
        'batch.id = :batchId',
        {
          batchId: query.batchId,
        },
      );
    }

    if (query.status) {
      builder.andWhere(
        'certificate.status = :status',
        {
          status: query.status,
        },
      );
    }

    this.applySearch(
      builder,
      query.search,
      [
        'certificate.certificateNumber',
        'certificate.studentName',
        'certificate.courseName',
        'student.studentId',
        'certificate.batchCode',
      ],
    );

    this.applyDateFilter(
      builder,
      'certificate.issuedOn',
      query,
    );

    builder
      .orderBy(
        'certificate.createdAt',
        'DESC',
      )
      .addOrderBy(
        'certificate.id',
        'DESC',
      );

    return this.paginate(builder, query);
  }

  // =====================================
  // CERTIFICATE DETAILS
  // =====================================

  async findCertificate(id: string) {
    const certificate =
      await this.dataSource.manager.findOne(
        StudentCertificate,
        {
          where: { id },
          relations: {
            enrollment: {
              student: true,
              course: true,
              batch: true,
            },
            finalResult: true,
          },
        },
      );

    if (!certificate) {
      throw new NotFoundException(
        'Certificate not found',
      );
    }

    return certificate;
  }

  // =====================================
  // ISSUE CERTIFICATE
  // =====================================

  async issueCertificate(
    dto: IssueCertificateDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const enrollment =
          await this.lockRecord(
            manager,
            CourseEnrollment,
            dto.enrollmentId,
            'Course enrollment',
            ['student', 'course', 'batch'],
          );

        if (
          enrollment.status !== 'COMPLETED' ||
          !enrollment.completedOn
        ) {
          throw new ConflictException(
            'Course must be completed before issuing a certificate',
          );
        }

        const existing =
          await manager.findOne(
            StudentCertificate,
            {
              where: {
                enrollment: {
                  id: enrollment.id,
                },
              },
            },
          );

        if (existing) {
          throw new ConflictException(
            'A certificate already exists for this enrollment',
          );
        }

        const finalResult =
          await manager.findOne(
            CourseFinalResult,
            {
              where: {
                enrollment: {
                  id: enrollment.id,
                },
              },
              order: {
                attemptNumber: 'DESC',
              },
            },
          );

        if (
          !finalResult ||
          finalResult.status !==
            CourseFinalResultStatus.PASSED
        ) {
          throw new ConflictException(
            'Student must pass the final examination before issuing a certificate',
          );
        }

        const issuedOn = this.validateDate(
          dto.issuedOn ?? this.today(),
          'Certificate issue date',
        );

        this.validateDateOrder(
          enrollment.completedOn,
          issuedOn,
          'Certificate issue date cannot be before course completion',
        );

        if (finalResult.examDate) {
          this.validateDateOrder(
            finalResult.examDate,
            issuedOn,
            'Certificate issue date cannot be before the final examination',
          );
        }

        const finalizedOn =
          new Intl.DateTimeFormat(
            'en-CA',
            {
              timeZone: 'Asia/Dhaka',
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
            },
          ).formatToParts(
            new Date(
              finalResult.finalizedAt,
            ),
          );

        const finalizedDate = [
          finalizedOn.find(
            (p) => p.type === 'year',
          )?.value,
          finalizedOn.find(
            (p) => p.type === 'month',
          )?.value,
          finalizedOn.find(
            (p) => p.type === 'day',
          )?.value,
        ].join('-');

        this.validateDateOrder(
          finalizedDate,
          issuedOn,
          'Certificate issue date cannot be before final result approval',
        );

        const year = issuedOn.slice(0, 4);

        const uniqueCode = randomUUID()
          .replace(/-/g, '')
          .toUpperCase();

        const certificateNumber =
          `SKY-CERT-${year}-${uniqueCode}`;

        const certificate = manager.create(
          StudentCertificate,
          {
            certificateNumber,

            enrollment,
            finalResult,

            studentName:
              enrollment.student.fullName,

            courseName:
              enrollment.course.name,

            batchCode:
              enrollment.batch.batchCode,

            courseCompletedOn:
              enrollment.completedOn,

            issuedOn,

            status:
              CertificateStatus.ISSUED,

            notes:
              this.optionalText(dto.notes),

            issuedById: actorId,

            revokedAt: null,
            revokedById: null,
            revocationReason: null,
          },
        );

        const saved = await manager.save(
          StudentCertificate,
          certificate,
        );

        await this.logActivity(
          manager,
          enrollment.student,
          actorId,
          'CERTIFICATE_ISSUED',
          'Course certificate issued',
          {
            certificateId: saved.id,
            certificateNumber:
              saved.certificateNumber,
            enrollmentId: enrollment.id,
            courseName: saved.courseName,
            issuedOn: saved.issuedOn,
          },
        );

        return {
          message:
            'Certificate issued successfully',
          certificate: saved,
        };
      },
    );
  }

  // =====================================
  // REVOKE CERTIFICATE
  // =====================================

  async revokeCertificate(
    id: string,
    dto: RevokeCertificateDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const certificate =
          await this.lockRecord(
            manager,
            StudentCertificate,
            id,
            'Certificate',
            [
              'enrollment',
              'enrollment.student',
            ],
          );

        if (
          certificate.status ===
          CertificateStatus.REVOKED
        ) {
          throw new ConflictException(
            'Certificate has already been revoked',
          );
        }

        certificate.status =
          CertificateStatus.REVOKED;

        certificate.revokedAt =
          new Date();

        certificate.revokedById =
          actorId;

        certificate.revocationReason =
          this.requiredText(
            dto.reason,
            'Revocation reason',
            3,
          );

        const saved = await manager.save(
          StudentCertificate,
          certificate,
        );

        await this.logActivity(
          manager,
          certificate.enrollment.student,
          actorId,
          'CERTIFICATE_REVOKED',
          'Course certificate revoked',
          {
            certificateId: saved.id,
            certificateNumber:
              saved.certificateNumber,
            reason:
              saved.revocationReason,
          },
        );

        return {
          message:
            'Certificate revoked successfully',
          certificate: saved,
        };
      },
    );
  }

  // =====================================
  // PART 02 — EMPLOYMENT MANAGEMENT
  // =====================================

    // =====================================
  // EMPLOYMENT DIRECTORY
  // =====================================

  async findEmployments(
    query: EmploymentQueryDto,
  ) {
    const builder = this.dataSource
      .getRepository(StudentEmployment)
      .createQueryBuilder('employment')
      .innerJoinAndSelect(
        'employment.student',
        'student',
      );

    if (query.studentId) {
      builder.andWhere(
        'student.id = :studentId',
        {
          studentId: query.studentId,
        },
      );
    }

    if (query.status) {
      builder.andWhere(
        'employment.status = :status',
        {
          status: query.status,
        },
      );
    }

    if (query.employmentType) {
      builder.andWhere(
        'employment.employmentType = :employmentType',
        {
          employmentType: query.employmentType,
        },
      );
    }

    if (query.source) {
      builder.andWhere(
        'employment.source = :source',
        {
          source: query.source,
        },
      );
    }

    this.applySearch(
      builder,
      query.search,
      [
        'student.fullName',
        'student.studentId',
        'student.phone',
        'employment.companyName',
        'employment.designation',
        'employment.officeLocation',
      ],
    );

    this.applyDateFilter(
      builder,
      'employment.joiningDate',
      query,
    );

    builder
      .orderBy(
        'employment.joiningDate',
        'DESC',
      )
      .addOrderBy(
        'employment.createdAt',
        'DESC',
      )
      .addOrderBy(
        'employment.id',
        'DESC',
      );

    return this.paginate(
      builder,
      query,
    );
  }

  // =====================================
  // EMPLOYMENT DETAILS
  // =====================================

  async findEmployment(id: string) {
    const employment =
      await this.dataSource.manager.findOne(
        StudentEmployment,
        {
          where: { id },

          relations: {
            student: true,
          },
        },
      );

    if (!employment) {
      throw new NotFoundException(
        'Employment record not found',
      );
    }

    return employment;
  }

  // =====================================
  // EMPLOYMENT DUPLICATE PROTECTION
  // =====================================

  private async ensureUniqueEmployment(
    manager: EntityManager,
    studentId: string,
    companyName: string,
    designation: string,
    joiningDate: string,
    excludeId?: string,
  ): Promise<void> {
    const builder = manager
      .getRepository(StudentEmployment)
      .createQueryBuilder('employment')
      .innerJoin(
        'employment.student',
        'student',
      )
      .where(
        'student.id = :studentId',
        { studentId },
      )
      .andWhere(
        'LOWER(TRIM(employment.companyName)) = :companyName',
        {
          companyName:
            companyName.trim().toLowerCase(),
        },
      )
      .andWhere(
        'LOWER(TRIM(employment.designation)) = :designation',
        {
          designation:
            designation.trim().toLowerCase(),
        },
      )
      .andWhere(
        'employment.joiningDate = :joiningDate',
        { joiningDate },
      );

    if (excludeId) {
      builder.andWhere(
        'employment.id != :excludeId',
        { excludeId },
      );
    }

    const duplicate =
      await builder.getOne();

    if (duplicate) {
      throw new ConflictException(
        'An identical employment record already exists for this student',
      );
    }
  }

  // =====================================
  // CREATE EMPLOYMENT
  // =====================================

  async createEmployment(
    studentId: string,
    dto: CreateEmploymentDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const student =
          await this.ensureStudent(
            studentId,
            manager,
            true,
          );

        const companyName =
          this.requiredText(
            dto.companyName,
            'Company name',
          );

        const designation =
          this.requiredText(
            dto.designation,
            'Designation',
          );

        const joiningDate =
          this.validateDate(
            dto.joiningDate,
            'Joining date',
          );

        await this.ensureUniqueEmployment(
          manager,
          student.id,
          companyName,
          designation,
          joiningDate,
        );

        const employment =
          manager.create(
            StudentEmployment,
            {
              student,

              companyName,

              designation,

              department:
                this.optionalText(
                  dto.department,
                ),

              officeLocation:
                this.optionalText(
                  dto.officeLocation,
                ),

              employmentType:
                dto.employmentType ??
                EmploymentType.FULL_TIME,

              source:
                dto.source ??
                EmploymentSource.SELF_MANAGED,

              joiningDate,

              leavingDate: null,

              status:
                EmploymentStatus.WORKING,

              monthlySalary:
                dto.monthlySalary === undefined ||
                dto.monthlySalary === null
                  ? null
                  : dto.monthlySalary.toFixed(2),

              salaryCurrency:
                dto.salaryCurrency ?? 'BDT',

              contactPerson:
                this.optionalText(
                  dto.contactPerson,
                ),

              contactPhone:
                this.optionalText(
                  dto.contactPhone,
                ),

              leavingReason: null,

              notes:
                this.optionalText(
                  dto.notes,
                ),

              createdById: actorId,

              updatedById: actorId,
            },
          );

        const saved =
          await manager.save(
            StudentEmployment,
            employment,
          );

        await this.logActivity(
          manager,
          student,
          actorId,
          'EMPLOYMENT_STARTED',
          'Student employment recorded',
          {
            employmentId: saved.id,
            companyName: saved.companyName,
            designation: saved.designation,
            joiningDate: saved.joiningDate,
            employmentType:
              saved.employmentType,
            source: saved.source,
            status: saved.status,
          },
        );

        return {
          message:
            'Employment record created successfully',

          employment: saved,
        };
      },
    );
  }

  // =====================================
  // UPDATE EMPLOYMENT
  // =====================================

  async updateEmployment(
    id: string,
    dto: UpdateEmploymentDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const existing =
          await manager.findOne(
            StudentEmployment,
            {
              where: { id },
              relations: {
                student: true,
              },
            },
          );

        if (!existing) {
          throw new NotFoundException(
            'Employment record not found',
          );
        }

        // Keep a consistent lock order:
        // student first, employment second.

        await this.ensureStudent(
          existing.student.id,
          manager,
          true,
        );

        const employment =
          await this.lockRecord(
            manager,
            StudentEmployment,
            id,
            'Employment record',
            ['student'],
          );

        const changes: Record<
          string,
          {
            previous: unknown;
            current: unknown;
          }
        > = {};

        function setValue<
          K extends keyof StudentEmployment,
        >(
          key: K,
          value: StudentEmployment[K],
        ) {
          if (employment[key] !== value) {
            changes[String(key)] = {
              previous: employment[key],
              current: value,
            };

            employment[key] = value;
          }
        }

        const companyName =
          dto.companyName === undefined
            ? employment.companyName
            : this.requiredText(
                dto.companyName,
                'Company name',
              );

        const designation =
          dto.designation === undefined
            ? employment.designation
            : this.requiredText(
                dto.designation,
                'Designation',
              );

        await this.ensureUniqueEmployment(
          manager,
          employment.student.id,
          companyName,
          designation,
          employment.joiningDate,
          employment.id,
        );

        setValue(
          'companyName',
          companyName,
        );

        setValue(
          'designation',
          designation,
        );

        if (dto.department !== undefined) {
          setValue(
            'department',
            this.optionalText(
              dto.department,
            ),
          );
        }

        if (
          dto.officeLocation !== undefined
        ) {
          setValue(
            'officeLocation',
            this.optionalText(
              dto.officeLocation,
            ),
          );
        }

        if (
          dto.employmentType !== undefined
        ) {
          if (
            !Object.values(
              EmploymentType,
            ).includes(dto.employmentType)
          ) {
            throw new BadRequestException(
              'Invalid employment type',
            );
          }

          setValue(
            'employmentType',
            dto.employmentType,
          );
        }

        if (dto.source !== undefined) {
          if (
            !Object.values(
              EmploymentSource,
            ).includes(dto.source)
          ) {
            throw new BadRequestException(
              'Invalid employment source',
            );
          }

          setValue(
            'source',
            dto.source,
          );
        }

        if (
          dto.monthlySalary !== undefined
        ) {
          setValue(
            'monthlySalary',
            dto.monthlySalary === null
              ? null
              : dto.monthlySalary.toFixed(2),
          );
        }

        if (
          dto.salaryCurrency !== undefined
        ) {
          if (
            typeof dto.salaryCurrency !==
              'string' ||
            !/^[A-Z]{3}$/.test(
              dto.salaryCurrency,
            )
          ) {
            throw new BadRequestException(
              'Invalid salary currency',
            );
          }

          setValue(
            'salaryCurrency',
            dto.salaryCurrency,
          );
        }

        if (
          dto.contactPerson !== undefined
        ) {
          setValue(
            'contactPerson',
            this.optionalText(
              dto.contactPerson,
            ),
          );
        }

        if (
          dto.contactPhone !== undefined
        ) {
          setValue(
            'contactPhone',
            this.optionalText(
              dto.contactPhone,
            ),
          );
        }

        if (dto.notes !== undefined) {
          setValue(
            'notes',
            this.optionalText(
              dto.notes,
            ),
          );
        }

        const changedFields =
          Object.keys(changes);

        if (changedFields.length === 0) {
          return {
            message:
              'No employment changes detected',

            employment,
          };
        }

        employment.updatedById =
          actorId;

        const saved =
          await manager.save(
            StudentEmployment,
            employment,
          );

        await this.logActivity(
          manager,
          employment.student,
          actorId,
          'EMPLOYMENT_UPDATED',
          'Student employment information updated',
          {
            employmentId: saved.id,
            companyName: saved.companyName,
            designation: saved.designation,
            changedFields,
          },
        );

        return {
          message:
            'Employment record updated successfully',

          employment: saved,
        };
      },
    );
  }

  // =====================================
  // END EMPLOYMENT
  // =====================================

  async endEmployment(
    id: string,
    dto: EndEmploymentDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const employment =
          await this.lockRecord(
            manager,
            StudentEmployment,
            id,
            'Employment record',
            ['student'],
          );

        if (
          employment.status !==
          EmploymentStatus.WORKING
        ) {
          throw new ConflictException(
            'This employment has already ended',
          );
        }

        const allowedStatuses:
          EmploymentStatus[] = [
            EmploymentStatus.RESIGNED,
            EmploymentStatus.TERMINATED,
            EmploymentStatus.CONTRACT_ENDED,
          ];

        if (
          !allowedStatuses.includes(
            dto.status,
          )
        ) {
          throw new BadRequestException(
            'Invalid employment ending status',
          );
        }

        const leavingDate =
          this.validateDate(
            dto.leavingDate,
            'Leaving date',
          );

        this.validateDateOrder(
          employment.joiningDate,
          leavingDate,
          'Leaving date cannot be before joining date',
        );

        const previousStatus =
          employment.status;

        employment.status =
          dto.status;

        employment.leavingDate =
          leavingDate;

        employment.leavingReason =
          this.optionalText(
            dto.leavingReason,
          );

        if (dto.notes !== undefined) {
          employment.notes =
            this.optionalText(
              dto.notes,
            );
        }

        employment.updatedById =
          actorId;

        const saved =
          await manager.save(
            StudentEmployment,
            employment,
          );

        await this.logActivity(
          manager,
          employment.student,
          actorId,
          'EMPLOYMENT_ENDED',
          'Student employment ended',
          {
            employmentId: saved.id,
            companyName: saved.companyName,
            designation: saved.designation,
            joiningDate: saved.joiningDate,
            leavingDate: saved.leavingDate,
            previousStatus,
            newStatus: saved.status,
            leavingReason: saved.leavingReason,
          },
        );

        return {
          message:
            'Employment ended successfully',

          employment: saved,
        };
      },
    );
  }

  // =====================================
  // STUDENT EMPLOYMENT HISTORY
  // =====================================

  async getStudentEmploymentHistory(
    studentId: string,
  ) {
    const student =
      await this.ensureStudent(
        studentId,
      );

    const history =
      await this.dataSource.manager.find(
        StudentEmployment,
        {
          where: {
            student: {
              id: studentId,
            },
          },

          order: {
            joiningDate: 'DESC',
            createdAt: 'DESC',
            id: 'DESC',
          },
        },
      );

    const currentEmployments =
      history.filter(
        (employment) =>
          employment.status ===
          EmploymentStatus.WORKING,
      );

    const previousEmployments =
      history.filter(
        (employment) =>
          employment.status !==
          EmploymentStatus.WORKING,
      );

    return {
      student: {
        id: student.id,
        studentId: student.studentId,
        fullName: student.fullName,
      },

      employmentStatus:
        currentEmployments.length > 0
          ? 'EMPLOYED'
          : history.length > 0
            ? 'NO_ACTIVE_EMPLOYMENT'
            : 'NO_EMPLOYMENT_RECORD',

      totalEmployments:
        history.length,

      activeEmployments:
        currentEmployments.length,

      endedEmployments:
        previousEmployments.length,

      academyPlacementCount:
        history.filter(
          (employment) =>
            employment.source ===
            EmploymentSource.ACADEMY_PLACEMENT,
        ).length,

      academyReferralCount:
        history.filter(
          (employment) =>
            employment.source ===
            EmploymentSource.ACADEMY_REFERRAL,
        ).length,

      currentEmployments,

      previousEmployments,

      history,
    };
  }

    // =====================================
  // BUSINESS DIRECTORY
  // =====================================

  async findBusinesses(query: BusinessQueryDto) {
    const builder = this.dataSource
      .getRepository(StudentBusiness)
      .createQueryBuilder('business')
      .innerJoinAndSelect(
        'business.student',
        'student',
      );

    if (query.studentId) {
      builder.andWhere(
        'student.id = :studentId',
        { studentId: query.studentId },
      );
    }

    if (query.status) {
      builder.andWhere(
        'business.status = :status',
        { status: query.status },
      );
    }

    if (query.businessType) {
      builder.andWhere(
        'business.businessType = :businessType',
        { businessType: query.businessType },
      );
    }

    if (query.source) {
      builder.andWhere(
        'business.source = :source',
        { source: query.source },
      );
    }

    this.applySearch(
      builder,
      query.search,
      [
        'student.fullName',
        'student.studentId',
        'student.phone',
        'business.businessName',
        'business.businessPhone',
        'business.businessEmail',
        'business.tradeLicenseNumber',
      ],
    );

    this.applyDateFilter(
      builder,
      'business.startedOn',
      query,
    );

    builder
      .orderBy('business.createdAt', 'DESC')
      .addOrderBy('business.id', 'DESC');

    return this.paginate(builder, query);
  }

  // =====================================
  // BUSINESS DETAILS
  // =====================================

  async findBusiness(id: string) {
    const business =
      await this.dataSource.manager.findOne(
        StudentBusiness,
        {
          where: { id },
          relations: {
            student: true,
          },
        },
      );

    if (!business) {
      throw new NotFoundException(
        'Business record not found',
      );
    }

    const supports =
      await this.dataSource.manager.find(
        StudentBusinessSupport,
        {
          where: {
            business: { id },
          },
          order: {
            requestedOn: 'DESC',
            createdAt: 'DESC',
            id: 'DESC',
          },
        },
      );

    return {
      business,
      supports,
      supportSummary: {
        total: supports.length,

        requested: supports.filter(
          (item) =>
            item.status ===
            BusinessSupportStatus.REQUESTED,
        ).length,

        inProgress: supports.filter(
          (item) =>
            item.status ===
            BusinessSupportStatus.IN_PROGRESS,
        ).length,

        completed: supports.filter(
          (item) =>
            item.status ===
            BusinessSupportStatus.COMPLETED,
        ).length,

        cancelled: supports.filter(
          (item) =>
            item.status ===
            BusinessSupportStatus.CANCELLED,
        ).length,
      },
    };
  }

  // =====================================
  // BUSINESS DUPLICATE PROTECTION
  // =====================================

  private async ensureUniqueBusiness(
    manager: EntityManager,
    studentId: string,
    businessName: string,
    excludeId?: string,
  ): Promise<void> {
    const builder = manager
      .getRepository(StudentBusiness)
      .createQueryBuilder('business')
      .innerJoin(
        'business.student',
        'student',
      )
      .where(
        'student.id = :studentId',
        { studentId },
      )
      .andWhere(
        'LOWER(TRIM(business.businessName)) = :businessName',
        {
          businessName:
            businessName.trim().toLowerCase(),
        },
      );

    if (excludeId) {
      builder.andWhere(
        'business.id != :excludeId',
        { excludeId },
      );
    }

    const duplicate = await builder.getOne();

    if (duplicate) {
      throw new ConflictException(
        'A business with this name already exists for this student',
      );
    }
  }

  // =====================================
  // CREATE BUSINESS
  // =====================================

  async createBusiness(
    studentId: string,
    dto: CreateBusinessDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const student =
          await this.ensureStudent(
            studentId,
            manager,
            true,
          );

        const businessName =
          this.requiredText(
            dto.businessName,
            'Business name',
          );

        const status =
          dto.status ??
          BusinessStatus.PLANNING;

        if (
          status !== BusinessStatus.PLANNING &&
          status !== BusinessStatus.ACTIVE
        ) {
          throw new BadRequestException(
            'A new business must be PLANNING or ACTIVE',
          );
        }

        let startedOn: string | null = null;

        if (
          status === BusinessStatus.ACTIVE
        ) {
          startedOn = this.validateDate(
            dto.startedOn ?? this.today(),
            'Business start date',
          );
        } else if (
          dto.startedOn !== undefined &&
          dto.startedOn !== null
        ) {
          throw new BadRequestException(
            'A planning business cannot have an actual start date',
          );
        }

        await this.ensureUniqueBusiness(
          manager,
          student.id,
          businessName,
        );

        const business = manager.create(
          StudentBusiness,
          {
            student,

            businessName,

            businessType:
              dto.businessType,

            source:
              dto.source ??
              BusinessSource.SELF_MANAGED,

            status,

            startedOn,

            closedOn: null,

            officeAddress:
              this.optionalText(
                dto.officeAddress,
              ),

            businessPhone:
              this.optionalText(
                dto.businessPhone,
              ),

            businessEmail:
              this.optionalText(
                dto.businessEmail,
              )?.toLowerCase() ?? null,

            website:
              this.optionalText(
                dto.website,
              ),

            facebookPage:
              this.optionalText(
                dto.facebookPage,
              ),

            tradeLicenseNumber:
              this.optionalText(
                dto.tradeLicenseNumber,
              ),

            civilAviationRegistration:
              this.optionalText(
                dto.civilAviationRegistration,
              ),

            iataNumber:
              this.optionalText(
                dto.iataNumber,
              ),

            closureReason: null,

            notes:
              this.optionalText(dto.notes),

            createdById: actorId,

            updatedById: actorId,
          },
        );

        const saved = await manager.save(
          StudentBusiness,
          business,
        );

        await this.logActivity(
          manager,
          student,
          actorId,

          'BUSINESS_CREATED',

          'Student business record created',

          {
            businessId: saved.id,
            businessName: saved.businessName,
            businessType: saved.businessType,
            status: saved.status,
            source: saved.source,
            startedOn: saved.startedOn,
          },
        );

        return {
          message:
            'Business record created successfully',

          business: saved,
        };
      },
    );
  }

  // =====================================
  // UPDATE BUSINESS INFORMATION
  // =====================================

  async updateBusiness(
    id: string,
    dto: UpdateBusinessDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const existing =
          await manager.findOne(
            StudentBusiness,
            {
              where: { id },
              relations: {
                student: true,
              },
            },
          );

        if (!existing) {
          throw new NotFoundException(
            'Business record not found',
          );
        }

        // Consistent lock order:
        // student first, business second.

        await this.ensureStudent(
          existing.student.id,
          manager,
          true,
        );

        const business =
          await this.lockRecord(
            manager,
            StudentBusiness,
            id,
            'Business record',
            ['student'],
          );

        const changes: string[] = [];

        function setValue<
          K extends keyof StudentBusiness,
        >(
          key: K,
          value: StudentBusiness[K],
        ) {
          if (business[key] !== value) {
            business[key] = value;
            changes.push(String(key));
          }
        }

        if (
          dto.businessName !== undefined
        ) {
          const businessName =
            this.requiredText(
              dto.businessName,
              'Business name',
            );

          await this.ensureUniqueBusiness(
            manager,
            business.student.id,
            businessName,
            business.id,
          );

          setValue(
            'businessName',
            businessName,
          );
        }

        if (
          dto.businessType !== undefined
        ) {
          if (dto.businessType === null) {
            throw new BadRequestException(
              'Business type cannot be null',
            );
          }

          setValue(
            'businessType',
            dto.businessType,
          );
        }

        if (dto.source !== undefined) {
          if (
            !Object.values(
              BusinessSource,
            ).includes(dto.source)
          ) {
            throw new BadRequestException(
              'Invalid business source',
            );
          }

          setValue('source', dto.source);
        }

        if (
          dto.officeAddress !== undefined
        ) {
          setValue(
            'officeAddress',
            this.optionalText(
              dto.officeAddress,
            ),
          );
        }

        if (
          dto.businessPhone !== undefined
        ) {
          setValue(
            'businessPhone',
            this.optionalText(
              dto.businessPhone,
            ),
          );
        }

        if (
          dto.businessEmail !== undefined
        ) {
          setValue(
            'businessEmail',
            this.optionalText(
              dto.businessEmail,
            )?.toLowerCase() ?? null,
          );
        }

        if (dto.website !== undefined) {
          setValue(
            'website',
            this.optionalText(dto.website),
          );
        }

        if (
          dto.facebookPage !== undefined
        ) {
          setValue(
            'facebookPage',
            this.optionalText(
              dto.facebookPage,
            ),
          );
        }

        if (
          dto.tradeLicenseNumber !==
          undefined
        ) {
          setValue(
            'tradeLicenseNumber',
            this.optionalText(
              dto.tradeLicenseNumber,
            ),
          );
        }

        if (
          dto.civilAviationRegistration !==
          undefined
        ) {
          setValue(
            'civilAviationRegistration',
            this.optionalText(
              dto.civilAviationRegistration,
            ),
          );
        }

        if (
          dto.iataNumber !== undefined
        ) {
          setValue(
            'iataNumber',
            this.optionalText(
              dto.iataNumber,
            ),
          );
        }

        if (dto.notes !== undefined) {
          setValue(
            'notes',
            this.optionalText(dto.notes),
          );
        }

        if (changes.length === 0) {
          return {
            message:
              'No business changes detected',

            business,
          };
        }

        business.updatedById = actorId;

        const saved = await manager.save(
          StudentBusiness,
          business,
        );

        await this.logActivity(
          manager,
          business.student,
          actorId,

          'BUSINESS_UPDATED',

          'Student business information updated',

          {
            businessId: saved.id,
            businessName: saved.businessName,
            changedFields: changes,
          },
        );

        return {
          message:
            'Business record updated successfully',

          business: saved,
        };
      },
    );
  }

  // =====================================
  // BUSINESS STATUS MANAGEMENT
  // =====================================

  async updateBusinessStatus(
    id: string,
    dto: UpdateBusinessStatusDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const business =
          await this.lockRecord(
            manager,
            StudentBusiness,
            id,
            'Business record',
            ['student'],
          );

        const previousStatus =
          business.status;

        if (previousStatus === dto.status) {
          throw new ConflictException(
            'Business already has this status',
          );
        }

        const allowedTransitions: Record<
          BusinessStatus,
          BusinessStatus[]
        > = {
          [BusinessStatus.PLANNING]: [
            BusinessStatus.ACTIVE,
          ],

          [BusinessStatus.ACTIVE]: [
            BusinessStatus.ON_HOLD,
            BusinessStatus.CLOSED,
          ],

          [BusinessStatus.ON_HOLD]: [
            BusinessStatus.ACTIVE,
            BusinessStatus.CLOSED,
          ],

          [BusinessStatus.CLOSED]: [],
        };

        if (
          !allowedTransitions[
            previousStatus
          ].includes(dto.status)
        ) {
          throw new ConflictException(
            `Cannot change business status from ${previousStatus} to ${dto.status}`,
          );
        }

        const isFirstActivation =
          previousStatus ===
            BusinessStatus.PLANNING &&
          dto.status ===
            BusinessStatus.ACTIVE;

        if (
          !isFirstActivation &&
          dto.startedOn !== undefined &&
          dto.startedOn !== null
        ) {
          throw new BadRequestException(
            'Start date can only be provided during first activation',
          );
        }

        if (
          dto.status !== BusinessStatus.CLOSED &&
          (
            dto.closedOn != null ||
            dto.closureReason != null
          )
        ) {
          throw new BadRequestException(
            'Closure information is only allowed when closing a business',
          );
        }

        if (isFirstActivation) {
          business.startedOn =
            this.validateDate(
              dto.startedOn ?? this.today(),
              'Business start date',
            );
        }

        if (
          dto.status === BusinessStatus.CLOSED
        ) {
          if (!business.startedOn) {
            throw new ConflictException(
              'Business start date is missing',
            );
          }

          const closedOn =
            this.validateDate(
              dto.closedOn ?? this.today(),
              'Business closure date',
            );

          this.validateDateOrder(
            business.startedOn,
            closedOn,
            'Business closure date cannot be before the start date',
          );

          const pendingSupports =
            await manager
              .getRepository(
                StudentBusinessSupport,
              )
              .createQueryBuilder('support')
              .innerJoin(
                'support.business',
                'business',
              )
              .where(
                'business.id = :businessId',
                { businessId: business.id },
              )
              .andWhere(
                'support.status IN (:...statuses)',
                {
                  statuses: [
                    BusinessSupportStatus.REQUESTED,
                    BusinessSupportStatus.IN_PROGRESS,
                  ],
                },
              )
              .getCount();

          if (pendingSupports > 0) {
            throw new ConflictException(
              'Complete or cancel pending business support requests before closing this business',
            );
          }

          business.closedOn = closedOn;

          business.closureReason =
            this.requiredText(
              dto.closureReason,
              'Business closure reason',
              3,
            );
        }

        business.status = dto.status;

        business.updatedById = actorId;

        const saved = await manager.save(
          StudentBusiness,
          business,
        );

        await this.logActivity(
          manager,
          business.student,
          actorId,

          'BUSINESS_STATUS_CHANGED',

          'Student business status changed',

          {
            businessId: saved.id,
            businessName: saved.businessName,
            previousStatus,
            newStatus: saved.status,
            startedOn: saved.startedOn,
            closedOn: saved.closedOn,
            closureReason:
              saved.closureReason,
          },
        );

        return {
          message:
            'Business status updated successfully',

          business: saved,
        };
      },
    );
  }

  // =====================================
  // STUDENT BUSINESS HISTORY
  // =====================================

  async getStudentBusinessHistory(
    studentId: string,
  ) {
    const student =
      await this.ensureStudent(studentId);

    const businesses =
      await this.dataSource.manager.find(
        StudentBusiness,
        {
          where: {
            student: {
              id: studentId,
            },
          },
          order: {
            createdAt: 'DESC',
            id: 'DESC',
          },
        },
      );

    const supports =
      await this.dataSource
        .getRepository(StudentBusinessSupport)
        .createQueryBuilder('support')
        .innerJoinAndSelect(
          'support.business',
          'business',
        )
        .innerJoin(
          'business.student',
          'student',
        )
        .where(
          'student.id = :studentId',
          { studentId },
        )
        .orderBy(
          'support.requestedOn',
          'DESC',
        )
        .addOrderBy(
          'support.createdAt',
          'DESC',
        )
        .getMany();

    return {
      student: {
        id: student.id,
        studentId: student.studentId,
        fullName: student.fullName,
      },

      totalBusinesses: businesses.length,

      activeBusinesses:
        businesses.filter(
          (business) =>
            business.status ===
            BusinessStatus.ACTIVE,
        ).length,

      planningBusinesses:
        businesses.filter(
          (business) =>
            business.status ===
            BusinessStatus.PLANNING,
        ).length,

      onHoldBusinesses:
        businesses.filter(
          (business) =>
            business.status ===
            BusinessStatus.ON_HOLD,
        ).length,

      closedBusinesses:
        businesses.filter(
          (business) =>
            business.status ===
            BusinessStatus.CLOSED,
        ).length,

      academySupportedBusinesses:
        businesses.filter(
          (business) =>
            business.source ===
            BusinessSource.ACADEMY_SUPPORTED,
        ).length,

      totalSupportRecords:
        supports.length,

      businesses: businesses.map(
        (business) => ({
          ...business,

          supports: supports.filter(
            (support) =>
              support.business.id ===
              business.id,
          ),
        }),
      ),
    };
  }

  // =====================================
  // BUSINESS SUPPORT DIRECTORY
  // =====================================

  async findBusinessSupports(
    query: BusinessSupportQueryDto,
  ) {
    const builder = this.dataSource
      .getRepository(StudentBusinessSupport)
      .createQueryBuilder('support')
      .innerJoinAndSelect(
        'support.business',
        'business',
      )
      .innerJoinAndSelect(
        'business.student',
        'student',
      );

    if (query.studentId) {
      builder.andWhere(
        'student.id = :studentId',
        { studentId: query.studentId },
      );
    }

    if (query.businessId) {
      builder.andWhere(
        'business.id = :businessId',
        { businessId: query.businessId },
      );
    }

    if (query.status) {
      builder.andWhere(
        'support.status = :status',
        { status: query.status },
      );
    }

    if (query.supportType) {
      builder.andWhere(
        'support.supportType = :supportType',
        { supportType: query.supportType },
      );
    }

    if (query.assignedToId) {
      builder.andWhere(
        'support.assignedToId = :assignedToId',
        { assignedToId: query.assignedToId },
      );
    }

    this.applySearch(
      builder,
      query.search,
      [
        'student.fullName',
        'student.studentId',
        'business.businessName',
        'support.title',
      ],
    );

    this.applyDateFilter(
      builder,
      'support.requestedOn',
      query,
    );

    builder
      .orderBy(
        'support.requestedOn',
        'DESC',
      )
      .addOrderBy(
        'support.createdAt',
        'DESC',
      )
      .addOrderBy(
        'support.id',
        'DESC',
      );

    return this.paginate(
      builder,
      query,
    );
  }

  // =====================================
  // BUSINESS SUPPORT DETAILS
  // =====================================

  async findBusinessSupport(id: string) {
    const support =
      await this.dataSource.manager.findOne(
        StudentBusinessSupport,
        {
          where: { id },

          relations: {
            business: {
              student: true,
            },
          },
        },
      );

    if (!support) {
      throw new NotFoundException(
        'Business support record not found',
      );
    }

    return support;
  }

  // =====================================
  // CREATE BUSINESS SUPPORT
  // =====================================

  async createBusinessSupport(
    businessId: string,
    dto: CreateBusinessSupportDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const business =
          await this.lockRecord(
            manager,
            StudentBusiness,
            businessId,
            'Business record',
            ['student'],
          );

        if (
          business.status ===
          BusinessStatus.CLOSED
        ) {
          throw new ConflictException(
            'Cannot create support for a closed business',
          );
        }

        const title =
          this.requiredText(
            dto.title,
            'Support title',
          );

        const requestedOn =
          this.validateDate(
            dto.requestedOn ?? this.today(),
            'Support request date',
          );

        await this.verifyAssignedUser(
          dto.assignedToId,
          manager,
        );

        const duplicate = await manager
          .getRepository(
            StudentBusinessSupport,
          )
          .createQueryBuilder('support')
          .innerJoin(
            'support.business',
            'business',
          )
          .where(
            'business.id = :businessId',
            { businessId: business.id },
          )
          .andWhere(
            'support.supportType = :supportType',
            { supportType: dto.supportType },
          )
          .andWhere(
            'LOWER(TRIM(support.title)) = :title',
            { title: title.toLowerCase() },
          )
          .andWhere(
            'support.status IN (:...statuses)',
            {
              statuses: [
                BusinessSupportStatus.REQUESTED,
                BusinessSupportStatus.IN_PROGRESS,
              ],
            },
          )
          .getOne();

        if (duplicate) {
          throw new ConflictException(
            'An identical pending support request already exists',
          );
        }

        const support = manager.create(
          StudentBusinessSupport,
          {
            business,

            supportType:
              dto.supportType,

            title,

            description:
              this.optionalText(
                dto.description,
              ),

            status:
              BusinessSupportStatus.REQUESTED,

            requestedOn,

            completedOn: null,

            assignedToId:
              dto.assignedToId ?? null,

            outcome: null,

            notes:
              this.optionalText(dto.notes),

            createdById: actorId,

            updatedById: actorId,
          },
        );

        const saved = await manager.save(
          StudentBusinessSupport,
          support,
        );

        await this.logActivity(
          manager,
          business.student,
          actorId,

          'BUSINESS_SUPPORT_REQUESTED',

          'Student business support requested',

          {
            supportId: saved.id,
            businessId: business.id,
            businessName: business.businessName,
            supportType: saved.supportType,
            title: saved.title,
            requestedOn: saved.requestedOn,
          },
        );

        return {
          message:
            'Business support request created successfully',

          support: saved,
        };
      },
    );
  }

  // =====================================
  // UPDATE BUSINESS SUPPORT
  // =====================================

  async updateBusinessSupport(
    id: string,
    dto: UpdateBusinessSupportDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const existing =
          await manager.findOne(
            StudentBusinessSupport,
            {
              where: { id },
              relations: {
                business: true,
              },
            },
          );

        if (!existing) {
          throw new NotFoundException(
            'Business support record not found',
          );
        }

        // Lock business before support.

        const business =
          await this.lockRecord(
            manager,
            StudentBusiness,
            existing.business.id,
            'Business record',
            ['student'],
          );

        const support =
          await this.lockRecord(
            manager,
            StudentBusinessSupport,
            id,
            'Business support record',
            [
              'business',
              'business.student',
            ],
          );

        if (
          business.status ===
          BusinessStatus.CLOSED
        ) {
          throw new ConflictException(
            'Cannot update support for a closed business',
          );
        }

        if (
          support.status ===
            BusinessSupportStatus.COMPLETED ||
          support.status ===
            BusinessSupportStatus.CANCELLED
        ) {
          throw new ConflictException(
            'Completed or cancelled support records cannot be edited',
          );
        }

        const title =
          dto.title === undefined
            ? support.title
            : this.requiredText(
                dto.title,
                'Support title',
              );

        if (dto.supportType === null) {
          throw new BadRequestException(
            'Support type cannot be null',
          );
        }

        const supportType =
          dto.supportType ??
          support.supportType;

        const duplicate = await manager
          .getRepository(
            StudentBusinessSupport,
          )
          .createQueryBuilder('support')
          .innerJoin(
            'support.business',
            'business',
          )
          .where(
            'business.id = :businessId',
            { businessId: business.id },
          )
          .andWhere(
            'support.id != :id',
            { id: support.id },
          )
          .andWhere(
            'support.supportType = :supportType',
            { supportType },
          )
          .andWhere(
            'LOWER(TRIM(support.title)) = :title',
            { title: title.toLowerCase() },
          )
          .andWhere(
            'support.status IN (:...statuses)',
            {
              statuses: [
                BusinessSupportStatus.REQUESTED,
                BusinessSupportStatus.IN_PROGRESS,
              ],
            },
          )
          .getOne();

        if (duplicate) {
          throw new ConflictException(
            'An identical pending support request already exists',
          );
        }

        const changes: string[] = [];

        function setValue<
          K extends keyof StudentBusinessSupport,
        >(
          key: K,
          value: StudentBusinessSupport[K],
        ) {
          if (support[key] !== value) {
            support[key] = value;
            changes.push(String(key));
          }
        }

        setValue('title', title);

        setValue(
          'supportType',
          supportType,
        );

        if (
          dto.description !== undefined
        ) {
          setValue(
            'description',
            this.optionalText(
              dto.description,
            ),
          );
        }

        if (
          dto.assignedToId !== undefined
        ) {
          await this.verifyAssignedUser(
            dto.assignedToId,
            manager,
          );

          setValue(
            'assignedToId',
            dto.assignedToId ?? null,
          );
        }

        if (dto.notes !== undefined) {
          setValue(
            'notes',
            this.optionalText(dto.notes),
          );
        }

        if (changes.length === 0) {
          return {
            message:
              'No support changes detected',

            support,
          };
        }

        support.updatedById = actorId;

        const saved = await manager.save(
          StudentBusinessSupport,
          support,
        );

        await this.logActivity(
          manager,
          business.student,
          actorId,

          'BUSINESS_SUPPORT_UPDATED',

          'Business support information updated',

          {
            supportId: saved.id,
            businessId: business.id,
            title: saved.title,
            changedFields: changes,
          },
        );

        return {
          message:
            'Business support updated successfully',

          support: saved,
        };
      },
    );
  }

  // =====================================
  // BUSINESS SUPPORT STATUS MANAGEMENT
  // =====================================

  async updateBusinessSupportStatus(
    id: string,
    dto: UpdateBusinessSupportStatusDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const existing =
          await manager.findOne(
            StudentBusinessSupport,
            {
              where: { id },
              relations: {
                business: true,
              },
            },
          );

        if (!existing) {
          throw new NotFoundException(
            'Business support record not found',
          );
        }

        const business =
          await this.lockRecord(
            manager,
            StudentBusiness,
            existing.business.id,
            'Business record',
            ['student'],
          );

        const support =
          await this.lockRecord(
            manager,
            StudentBusinessSupport,
            id,
            'Business support record',
            [
              'business',
              'business.student',
            ],
          );

        if (
          business.status ===
          BusinessStatus.CLOSED
        ) {
          throw new ConflictException(
            'Cannot update support for a closed business',
          );
        }

        const previousStatus =
          support.status;

        if (previousStatus === dto.status) {
          throw new ConflictException(
            'Support request already has this status',
          );
        }

        const allowedTransitions: Record<
          BusinessSupportStatus,
          BusinessSupportStatus[]
        > = {
          [BusinessSupportStatus.REQUESTED]: [
            BusinessSupportStatus.IN_PROGRESS,
            BusinessSupportStatus.COMPLETED,
            BusinessSupportStatus.CANCELLED,
          ],

          [BusinessSupportStatus.IN_PROGRESS]: [
            BusinessSupportStatus.COMPLETED,
            BusinessSupportStatus.CANCELLED,
          ],

          [BusinessSupportStatus.COMPLETED]: [],

          [BusinessSupportStatus.CANCELLED]: [],
        };

        if (
          !allowedTransitions[
            previousStatus
          ].includes(dto.status)
        ) {
          throw new ConflictException(
            `Cannot change support status from ${previousStatus} to ${dto.status}`,
          );
        }

        if (
          dto.status !==
            BusinessSupportStatus.COMPLETED &&
          dto.completedOn != null
        ) {
          throw new BadRequestException(
            'Completion date is only allowed when completing support',
          );
        }

        if (
          dto.status ===
          BusinessSupportStatus.COMPLETED
        ) {
          const completedOn =
            this.validateDate(
              dto.completedOn ??
                this.today(),
              'Support completion date',
            );

          this.validateDateOrder(
            support.requestedOn,
            completedOn,
            'Support completion date cannot be before request date',
          );

          support.completedOn =
            completedOn;

          support.outcome =
            this.requiredText(
              dto.outcome,
              'Support completion outcome',
              3,
            );
        }

        if (
          dto.status ===
          BusinessSupportStatus.CANCELLED
        ) {
          support.outcome =
            this.requiredText(
              dto.outcome,
              'Cancellation reason',
              3,
            );
        }

        if (
          dto.status ===
            BusinessSupportStatus.IN_PROGRESS &&
          dto.outcome !== undefined
        ) {
          support.outcome =
            this.optionalText(
              dto.outcome,
            );
        }

        if (dto.notes !== undefined) {
          support.notes =
            this.optionalText(dto.notes);
        }

        support.status = dto.status;

        support.updatedById = actorId;

        const saved = await manager.save(
          StudentBusinessSupport,
          support,
        );

        await this.logActivity(
          manager,
          business.student,
          actorId,

          'BUSINESS_SUPPORT_STATUS_CHANGED',

          'Business support status changed',

          {
            supportId: saved.id,
            businessId: business.id,
            businessName: business.businessName,
            supportType: saved.supportType,
            title: saved.title,
            previousStatus,
            newStatus: saved.status,
            completedOn: saved.completedOn,
            outcome: saved.outcome,
          },
        );

        return {
          message:
            'Business support status updated successfully',

          support: saved,
        };
      },
    );
  }

    // =====================================
  // FOLLOW-UP DIRECTORY
  // =====================================

  async findFollowUps(query: FollowUpQueryDto) {
    const builder = this.dataSource
      .getRepository(StudentFollowUp)
      .createQueryBuilder('followUp')
      .innerJoinAndSelect(
        'followUp.student',
        'student',
      );

    const today = this.today();

    if (query.studentId) {
      builder.andWhere(
        'student.id = :studentId',
        { studentId: query.studentId },
      );
    }

    if (query.status) {
      builder.andWhere(
        'followUp.status = :status',
        { status: query.status },
      );
    }

    if (query.followUpType) {
      builder.andWhere(
        'followUp.followUpType = :followUpType',
        {
          followUpType: query.followUpType,
        },
      );
    }

    if (query.priority) {
      builder.andWhere(
        'followUp.priority = :priority',
        { priority: query.priority },
      );
    }

    if (query.assignedToId) {
      builder.andWhere(
        'followUp.assignedToId = :assignedToId',
        {
          assignedToId: query.assignedToId,
        },
      );
    }

    if (query.scheduleFilter) {
      builder.andWhere(
        'followUp.status = :pendingStatus',
        {
          pendingStatus:
            FollowUpStatus.PENDING,
        },
      );

      if (query.scheduleFilter === 'TODAY') {
        builder.andWhere(
          'followUp.scheduledOn = :today',
          { today },
        );
      }

      if (
        query.scheduleFilter === 'OVERDUE'
      ) {
        builder.andWhere(
          'followUp.scheduledOn < :today',
          { today },
        );
      }

      if (
        query.scheduleFilter === 'UPCOMING'
      ) {
        builder.andWhere(
          'followUp.scheduledOn > :today',
          { today },
        );
      }
    }

    this.applySearch(
      builder,
      query.search,
      [
        'student.fullName',
        'student.studentId',
        'student.phone',
        'followUp.title',
        'followUp.notes',
      ],
    );

    this.applyDateFilter(
      builder,
      'followUp.scheduledOn',
      query,
    );

    builder
      .orderBy(
        'followUp.scheduledOn',
        'ASC',
      )
      .addOrderBy(
        'followUp.priority',
        'DESC',
      )
      .addOrderBy(
        'followUp.createdAt',
        'DESC',
      )
      .addOrderBy(
        'followUp.id',
        'DESC',
      );

    const result = await this.paginate(
      builder,
      query,
    );

    return {
      ...result,

      data: result.data.map(
        (followUp) => ({
          ...followUp,

          isOverdue:
            followUp.status ===
              FollowUpStatus.PENDING &&
            followUp.scheduledOn < today,

          isDueToday:
            followUp.status ===
              FollowUpStatus.PENDING &&
            followUp.scheduledOn === today,
        }),
      ),
    };
  }

  // =====================================
  // FOLLOW-UP DETAILS
  // =====================================

  async findFollowUp(id: string) {
    const followUp =
      await this.dataSource.manager.findOne(
        StudentFollowUp,
        {
          where: { id },

          relations: {
            student: true,
          },
        },
      );

    if (!followUp) {
      throw new NotFoundException(
        'Follow-up record not found',
      );
    }

    return {
      ...followUp,

      isOverdue:
        followUp.status ===
          FollowUpStatus.PENDING &&
        followUp.scheduledOn < this.today(),

      isDueToday:
        followUp.status ===
          FollowUpStatus.PENDING &&
        followUp.scheduledOn === this.today(),
    };
  }

  // =====================================
  // FOLLOW-UP DUPLICATE PROTECTION
  // =====================================

  private async ensureUniqueFollowUp(
    manager: EntityManager,
    studentId: string,
    title: string,
    followUpType: FollowUpType,
    scheduledOn: string,
    excludeId?: string,
  ): Promise<void> {
    const builder = manager
      .getRepository(StudentFollowUp)
      .createQueryBuilder('followUp')
      .innerJoin(
        'followUp.student',
        'student',
      )
      .where(
        'student.id = :studentId',
        { studentId },
      )
      .andWhere(
        'LOWER(TRIM(followUp.title)) = :title',
        {
          title: title.trim().toLowerCase(),
        },
      )
      .andWhere(
        'followUp.followUpType = :followUpType',
        { followUpType },
      )
      .andWhere(
        'followUp.scheduledOn = :scheduledOn',
        { scheduledOn },
      )
      .andWhere(
        'followUp.status = :status',
        {
          status: FollowUpStatus.PENDING,
        },
      );

    if (excludeId) {
      builder.andWhere(
        'followUp.id != :excludeId',
        { excludeId },
      );
    }

    const duplicate = await builder.getOne();

    if (duplicate) {
      throw new ConflictException(
        'An identical pending follow-up already exists for this student',
      );
    }
  }

  // =====================================
  // CREATE FOLLOW-UP
  // =====================================

  async createFollowUp(
    studentId: string,
    dto: CreateFollowUpDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const student =
          await this.ensureStudent(
            studentId,
            manager,
            true,
          );

        const title =
          this.requiredText(
            dto.title,
            'Follow-up title',
          );

        const scheduledOn =
          this.validateDate(
            dto.scheduledOn,
            'Scheduled date',
            true,
          );

        const followUpType =
          dto.followUpType ??
          FollowUpType.GENERAL;

        await this.verifyAssignedUser(
          dto.assignedToId,
          manager,
        );

        await this.ensureUniqueFollowUp(
          manager,
          student.id,
          title,
          followUpType,
          scheduledOn,
        );

        const followUp = manager.create(
          StudentFollowUp,
          {
            student,

            title,

            followUpType,

            channel:
              dto.channel ?? null,

            priority:
              dto.priority ??
              FollowUpPriority.NORMAL,

            status:
              FollowUpStatus.PENDING,

            scheduledOn,

            contactedAt: null,

            outcome: null,

            notes:
              this.optionalText(dto.notes),

            nextFollowUpOn: null,

            assignedToId:
              dto.assignedToId ?? null,

            completedAt: null,

            completedById: null,

            cancellationReason: null,

            createdById: actorId,

            updatedById: actorId,
          },
        );

        const saved = await manager.save(
          StudentFollowUp,
          followUp,
        );

        await this.logActivity(
          manager,
          student,
          actorId,

          'FOLLOW_UP_CREATED',

          'Student follow-up scheduled',

          {
            followUpId: saved.id,
            title: saved.title,
            followUpType: saved.followUpType,
            scheduledOn: saved.scheduledOn,
            priority: saved.priority,
            assignedToId: saved.assignedToId,
          },
        );

        return {
          message:
            'Follow-up created successfully',

          followUp: saved,
        };
      },
    );
  }

  // =====================================
  // UPDATE FOLLOW-UP
  // =====================================

  async updateFollowUp(
    id: string,
    dto: UpdateFollowUpDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const existing =
          await manager.findOne(
            StudentFollowUp,
            {
              where: { id },
              relations: {
                student: true,
              },
            },
          );

        if (!existing) {
          throw new NotFoundException(
            'Follow-up record not found',
          );
        }

        // Lock student before follow-up.

        await this.ensureStudent(
          existing.student.id,
          manager,
          true,
        );

        const followUp =
          await this.lockRecord(
            manager,
            StudentFollowUp,
            id,
            'Follow-up record',
            ['student'],
          );

        if (
          followUp.status !==
          FollowUpStatus.PENDING
        ) {
          throw new ConflictException(
            'Only pending follow-ups can be updated',
          );
        }

        const title =
          dto.title === undefined
            ? followUp.title
            : this.requiredText(
                dto.title,
                'Follow-up title',
              );

        if (dto.followUpType === null) {
          throw new BadRequestException(
            'Follow-up type cannot be null',
          );
        }

        if (dto.priority === null) {
          throw new BadRequestException(
            'Priority cannot be null',
          );
        }

        const followUpType =
          dto.followUpType ??
          followUp.followUpType;

        const scheduledOn =
          dto.scheduledOn === undefined
            ? followUp.scheduledOn
            : this.validateDate(
                dto.scheduledOn,
                'Scheduled date',
                true,
              );

        await this.ensureUniqueFollowUp(
          manager,
          followUp.student.id,
          title,
          followUpType,
          scheduledOn,
          followUp.id,
        );

        const changes: string[] = [];

        function setValue<
          K extends keyof StudentFollowUp,
        >(
          key: K,
          value: StudentFollowUp[K],
        ) {
          if (followUp[key] !== value) {
            followUp[key] = value;
            changes.push(String(key));
          }
        }

        setValue('title', title);

        setValue(
          'followUpType',
          followUpType,
        );

        setValue(
          'scheduledOn',
          scheduledOn,
        );

        if (dto.channel !== undefined) {
          setValue(
            'channel',
            dto.channel ?? null,
          );
        }

        if (dto.priority !== undefined) {
          setValue(
            'priority',
            dto.priority,
          );
        }

        if (
          dto.assignedToId !== undefined
        ) {
          await this.verifyAssignedUser(
            dto.assignedToId,
            manager,
          );

          setValue(
            'assignedToId',
            dto.assignedToId ?? null,
          );
        }

        if (dto.notes !== undefined) {
          setValue(
            'notes',
            this.optionalText(dto.notes),
          );
        }

        if (changes.length === 0) {
          return {
            message:
              'No follow-up changes detected',

            followUp,
          };
        }

        followUp.updatedById = actorId;

        const saved = await manager.save(
          StudentFollowUp,
          followUp,
        );

        await this.logActivity(
          manager,
          followUp.student,
          actorId,

          'FOLLOW_UP_UPDATED',

          'Student follow-up updated',

          {
            followUpId: saved.id,
            title: saved.title,
            scheduledOn: saved.scheduledOn,
            changedFields: changes,
          },
        );

        return {
          message:
            'Follow-up updated successfully',

          followUp: saved,
        };
      },
    );
  }

  // =====================================
  // COMPLETE FOLLOW-UP
  // =====================================

  async completeFollowUp(
    id: string,
    dto: CompleteFollowUpDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const existing =
          await manager.findOne(
            StudentFollowUp,
            {
              where: { id },
              relations: {
                student: true,
              },
            },
          );

        if (!existing) {
          throw new NotFoundException(
            'Follow-up record not found',
          );
        }

        // Keep the same lock order used
        // when creating or updating follow-ups.

        await this.ensureStudent(
          existing.student.id,
          manager,
          true,
        );

        const followUp =
          await this.lockRecord(
            manager,
            StudentFollowUp,
            id,
            'Follow-up record',
            ['student'],
          );

        if (
          followUp.status !==
          FollowUpStatus.PENDING
        ) {
          throw new ConflictException(
            'Only pending follow-ups can be completed',
          );
        }

        const now = new Date();

        const contactedAt =
          dto.contactedAt
            ? new Date(dto.contactedAt)
            : now;

        if (
          Number.isNaN(
            contactedAt.getTime(),
          )
        ) {
          throw new BadRequestException(
            'Invalid contact date and time',
          );
        }

        if (
          contactedAt.getTime() >
          now.getTime()
        ) {
          throw new BadRequestException(
            'Contact date cannot be in the future',
          );
        }

        let nextFollowUpOn:
          string | null = null;

        if (dto.nextFollowUpOn != null) {
          nextFollowUpOn =
            this.validateDate(
              dto.nextFollowUpOn,
              'Next follow-up date',
              true,
            );

          if (
            nextFollowUpOn < this.today()
          ) {
            throw new BadRequestException(
              'Next follow-up date cannot be in the past',
            );
          }
        }

        if (
          dto.createNextFollowUp === true &&
          !nextFollowUpOn
        ) {
          throw new BadRequestException(
            'Next follow-up date is required',
          );
        }

        if (
          dto.createNextFollowUp === true &&
          nextFollowUpOn
        ) {
          await this.ensureUniqueFollowUp(
            manager,
            followUp.student.id,
            followUp.title,
            followUp.followUpType,
            nextFollowUpOn,
            followUp.id,
          );

          await this.verifyAssignedUser(
            followUp.assignedToId,
            manager,
          );
        }

        followUp.status =
          FollowUpStatus.COMPLETED;

        followUp.outcome =
          dto.outcome;

        followUp.contactedAt =
          contactedAt;

        followUp.completedAt =
          now;

        followUp.completedById =
          actorId;

        followUp.nextFollowUpOn =
          nextFollowUpOn;

        followUp.updatedById =
          actorId;

        if (dto.channel !== undefined) {
          followUp.channel =
            dto.channel ?? null;
        }

        if (dto.notes !== undefined) {
          followUp.notes =
            this.optionalText(dto.notes);
        }

        const saved = await manager.save(
          StudentFollowUp,
          followUp,
        );

        await this.logActivity(
          manager,
          followUp.student,
          actorId,

          'FOLLOW_UP_COMPLETED',

          'Student follow-up completed',

          {
            followUpId: saved.id,
            title: saved.title,
            outcome: saved.outcome,
            channel: saved.channel,
            contactedAt: saved.contactedAt,
            completedAt: saved.completedAt,
            nextFollowUpOn:
              saved.nextFollowUpOn,
          },
        );

        let nextFollowUp:
          StudentFollowUp | null = null;

        if (
          dto.createNextFollowUp === true &&
          nextFollowUpOn
        ) {
          const nextRecord =
            manager.create(
              StudentFollowUp,
              {
                student: followUp.student,

                title: followUp.title,

                followUpType:
                  followUp.followUpType,

                channel:
                  followUp.channel,

                priority:
                  followUp.priority,

                status:
                  FollowUpStatus.PENDING,

                scheduledOn:
                  nextFollowUpOn,

                contactedAt: null,

                outcome: null,

                notes:
                  'Scheduled from a previous follow-up.',

                nextFollowUpOn: null,

                assignedToId:
                  followUp.assignedToId,

                completedAt: null,

                completedById: null,

                cancellationReason: null,

                createdById: actorId,

                updatedById: actorId,
              },
            );

          nextFollowUp =
            await manager.save(
              StudentFollowUp,
              nextRecord,
            );

          await this.logActivity(
            manager,
            followUp.student,
            actorId,

            'FOLLOW_UP_RESCHEDULED',

            'Next student follow-up scheduled',

            {
              previousFollowUpId:
                saved.id,

              followUpId:
                nextFollowUp.id,

              title:
                nextFollowUp.title,

              scheduledOn:
                nextFollowUp.scheduledOn,
            },
          );
        }

        return {
          message:
            nextFollowUp
              ? 'Follow-up completed and next follow-up scheduled successfully'
              : 'Follow-up completed successfully',

          followUp: saved,

          nextFollowUp,
        };
      },
    );
  }

  // =====================================
  // CANCEL FOLLOW-UP
  // =====================================

  async cancelFollowUp(
    id: string,
    dto: CancelFollowUpDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const followUp =
          await this.lockRecord(
            manager,
            StudentFollowUp,
            id,
            'Follow-up record',
            ['student'],
          );

        if (
          followUp.status !==
          FollowUpStatus.PENDING
        ) {
          throw new ConflictException(
            'Only pending follow-ups can be cancelled',
          );
        }

        followUp.status =
          FollowUpStatus.CANCELLED;

        followUp.cancellationReason =
          this.requiredText(
            dto.reason,
            'Cancellation reason',
            3,
          );

        followUp.updatedById =
          actorId;

        const saved = await manager.save(
          StudentFollowUp,
          followUp,
        );

        await this.logActivity(
          manager,
          followUp.student,
          actorId,

          'FOLLOW_UP_CANCELLED',

          'Student follow-up cancelled',

          {
            followUpId: saved.id,
            title: saved.title,
            reason:
              saved.cancellationReason,
          },
        );

        return {
          message:
            'Follow-up cancelled successfully',

          followUp: saved,
        };
      },
    );
  }

  // =====================================
  // STUDENT FOLLOW-UP HISTORY
  // =====================================

  async getStudentFollowUpHistory(
    studentId: string,
  ) {
    const student =
      await this.ensureStudent(studentId);

    const history =
      await this.dataSource.manager.find(
        StudentFollowUp,
        {
          where: {
            student: {
              id: studentId,
            },
          },

          order: {
            scheduledOn: 'DESC',
            createdAt: 'DESC',
            id: 'DESC',
          },
        },
      );

    const today = this.today();

    const pending = history.filter(
      (item) =>
        item.status ===
        FollowUpStatus.PENDING,
    );

    const completed = history.filter(
      (item) =>
        item.status ===
        FollowUpStatus.COMPLETED,
    );

    const cancelled = history.filter(
      (item) =>
        item.status ===
        FollowUpStatus.CANCELLED,
    );

    const overdue = pending.filter(
      (item) =>
        item.scheduledOn < today,
    );

    const dueToday = pending.filter(
      (item) =>
        item.scheduledOn === today,
    );

    const upcoming = pending.filter(
      (item) =>
        item.scheduledOn > today,
    );

    const nextPendingFollowUp =
      [...pending].sort(
        (a, b) =>
          a.scheduledOn.localeCompare(
            b.scheduledOn,
          ) ||
          a.createdAt.getTime() -
            b.createdAt.getTime(),
      )[0] ?? null;

    return {
      student: {
        id: student.id,
        studentId: student.studentId,
        fullName: student.fullName,
      },

      totalFollowUps:
        history.length,

      pendingFollowUps:
        pending.length,

      completedFollowUps:
        completed.length,

      cancelledFollowUps:
        cancelled.length,

      overdueFollowUps:
        overdue.length,

      todayFollowUps:
        dueToday.length,

      upcomingFollowUps:
        upcoming.length,

      nextPendingFollowUp,

      history: history.map(
        (followUp) => ({
          ...followUp,

          isOverdue:
            followUp.status ===
              FollowUpStatus.PENDING &&
            followUp.scheduledOn < today,

          isDueToday:
            followUp.status ===
              FollowUpStatus.PENDING &&
            followUp.scheduledOn === today,
        }),
      ),
    };
  }

  // =====================================
  // STUDENT CERTIFICATE HISTORY
  // =====================================

  async getStudentCertificateHistory(
    studentId: string,
  ) {
    const student =
      await this.ensureStudent(studentId);

    const certificates =
      await this.dataSource
        .getRepository(StudentCertificate)
        .createQueryBuilder('certificate')
        .innerJoinAndSelect(
          'certificate.enrollment',
          'enrollment',
        )
        .innerJoin(
          'enrollment.student',
          'student',
        )
        .innerJoinAndSelect(
          'enrollment.course',
          'course',
        )
        .innerJoinAndSelect(
          'enrollment.batch',
          'batch',
        )
        .innerJoinAndSelect(
          'certificate.finalResult',
          'finalResult',
        )
        .where(
          'student.id = :studentId',
          { studentId },
        )
        .orderBy(
          'certificate.issuedOn',
          'DESC',
        )
        .addOrderBy(
          'certificate.createdAt',
          'DESC',
        )
        .addOrderBy(
          'certificate.id',
          'DESC',
        )
        .getMany();

    return {
      student: {
        id: student.id,
        studentId: student.studentId,
        fullName: student.fullName,
      },

      totalCertificates:
        certificates.length,

      issuedCertificates:
        certificates.filter(
          (certificate) =>
            certificate.status ===
            CertificateStatus.ISSUED,
        ).length,

      revokedCertificates:
        certificates.filter(
          (certificate) =>
            certificate.status ===
            CertificateStatus.REVOKED,
        ).length,

      certificates,
    };
  }

  // =====================================
  // COMPLETE STUDENT LIFECYCLE PROFILE
  // =====================================

  async getStudentLifecycle(
    studentId: string,
  ) {
    const student =
      await this.ensureStudent(studentId);

    const [
      enrollments,
      finalResults,
      certificateHistory,
      employmentHistory,
      businessHistory,
      followUpHistory,
      activities,
    ] = await Promise.all([
      this.dataSource.manager.find(
        CourseEnrollment,
        {
          where: {
            student: {
              id: studentId,
            },
          },

          relations: {
            course: true,
            batch: true,
          },

          order: {
            createdAt: 'DESC',
            id: 'DESC',
          },
        },
      ),

      this.dataSource
        .getRepository(CourseFinalResult)
        .createQueryBuilder('finalResult')
        .innerJoinAndSelect(
          'finalResult.enrollment',
          'enrollment',
        )
        .innerJoin(
          'enrollment.student',
          'student',
        )
        .innerJoinAndSelect(
          'finalResult.assessmentResult',
          'assessmentResult',
        )
        .innerJoinAndSelect(
          'assessmentResult.assessment',
          'assessment',
        )
        .where(
          'student.id = :studentId',
          { studentId },
        )
        .orderBy(
          'finalResult.attemptNumber',
          'DESC',
        )
        .addOrderBy(
          'finalResult.finalizedAt',
          'DESC',
        )
        .getMany(),

      this.getStudentCertificateHistory(
        studentId,
      ),

      this.getStudentEmploymentHistory(
        studentId,
      ),

      this.getStudentBusinessHistory(
        studentId,
      ),

      this.getStudentFollowUpHistory(
        studentId,
      ),

      this.dataSource.manager.find(
        StudentActivity,
        {
          where: {
            student: {
              id: studentId,
            },
          },

          order: {
            createdAt: 'DESC',
            id: 'DESC',
          },

          take: 100,
        },
      ),
    ]);

    const academicHistory =
      enrollments.map(
        (enrollment) => {
          const attempts =
            finalResults.filter(
              (result) =>
                result.enrollment.id ===
                enrollment.id,
            );

          const currentResult: CourseFinalResult | null =
  attempts.length > 0 ? attempts[0] : null;

const finalResultStatus:
  | CourseFinalResultStatus
  | 'NOT_EVALUATED' =
  currentResult?.status ?? 'NOT_EVALUATED';

          const certificate =
            certificateHistory.certificates.find(
              (item) =>
                item.enrollment.id ===
                enrollment.id,
            ) ?? null;

          const certificateEligible =
            enrollment.status === 'COMPLETED' &&
            Boolean(enrollment.completedOn) &&
            currentResult?.status ===
              CourseFinalResultStatus.PASSED &&
            !certificate;

          return {
            enrollmentId:
              enrollment.id,

            enrollmentStatus:
              enrollment.status,

            enrolledOn:
              enrollment.enrolledOn,

            completedOn:
              enrollment.completedOn,

            course:
              enrollment.course,

            batch:
              enrollment.batch,

            finalResultStatus,

            totalAttempts:
              attempts.length,

            currentResult,

            examinationHistory:
              attempts,

            certificateEligible,

            certificate,
          };
        },
      );

    const employed =
      employmentHistory.activeEmployments > 0;

    const businessOwner =
      businessHistory.activeBusinesses > 0;

    const careerStatus =
      employed && businessOwner
        ? 'EMPLOYED_AND_BUSINESS_OWNER'
        : employed
          ? 'EMPLOYED'
          : businessOwner
            ? 'BUSINESS_OWNER'
            : employmentHistory.totalEmployments > 0 ||
                businessHistory.totalBusinesses > 0
              ? 'NO_ACTIVE_CAREER_RECORD'
              : 'NO_CAREER_RECORD';

    return {
      student,

      summary: {
        totalEnrollments:
          enrollments.length,

        activeEnrollments:
          enrollments.filter(
            (item) =>
              item.status === 'ACTIVE',
          ).length,

        completedEnrollments:
          enrollments.filter(
            (item) =>
              item.status === 'COMPLETED',
          ).length,

        passedCourses:
          academicHistory.filter(
            (item) =>
              item.finalResultStatus ===
              CourseFinalResultStatus.PASSED,
          ).length,

        failedCourses:
          academicHistory.filter(
            (item) =>
              item.finalResultStatus ===
              CourseFinalResultStatus.FAILED,
          ).length,

        notEvaluatedCourses:
          academicHistory.filter(
            (item) =>
              item.finalResultStatus ===
              'NOT_EVALUATED',
          ).length,

        certificateEligibleCourses:
          academicHistory.filter(
            (item) =>
              item.certificateEligible,
          ).length,

        issuedCertificates:
          certificateHistory.issuedCertificates,

        totalEmploymentRecords:
          employmentHistory.totalEmployments,

        activeEmployments:
          employmentHistory.activeEmployments,

        totalBusinesses:
          businessHistory.totalBusinesses,

        activeBusinesses:
          businessHistory.activeBusinesses,

        pendingFollowUps:
          followUpHistory.pendingFollowUps,

        overdueFollowUps:
          followUpHistory.overdueFollowUps,

        careerStatus,
      },

      academics:
        academicHistory,

      certificates:
        certificateHistory,

      employment:
        employmentHistory,

      businesses:
        businessHistory,

      followUps:
        followUpHistory,

      activities,
    };
  }

  // =====================================
  // LIFECYCLE DASHBOARD ANALYTICS
  // =====================================

  async getDashboardSummary() {
    const today = this.today();

    const manager =
      this.dataSource.manager;

    const [
      totalStudents,
      completedEnrollments,
      finalResults,
      certificateRows,
      employmentRows,
      businessRows,
      supportRows,
      followUpRows,
      eligibleCertificates,
    ] = await Promise.all([
      manager.count(Student),

      manager
        .getRepository(CourseEnrollment)
        .createQueryBuilder('enrollment')
        .where(
          'enrollment.status = :status',
          { status: 'COMPLETED' },
        )
        .getCount(),

      manager
        .getRepository(CourseFinalResult)
        .createQueryBuilder('result')
        .innerJoinAndSelect(
          'result.enrollment',
          'enrollment',
        )
        .where(`
          result."attemptNumber" = (
            SELECT MAX(latest."attemptNumber")
            FROM course_final_results latest
            WHERE latest.enrollment_id =
              enrollment.id
          )
        `)
        .getMany(),

      manager
        .getRepository(StudentCertificate)
        .createQueryBuilder('certificate')
        .select(
          'certificate.status',
          'status',
        )
        .addSelect(
          'COUNT(*)',
          'count',
        )
        .groupBy(
          'certificate.status',
        )
        .getRawMany<{
          status: string;
          count: string;
        }>(),

      manager
        .getRepository(StudentEmployment)
        .createQueryBuilder('employment')
        .innerJoin(
          'employment.student',
          'student',
        )
        .select(
          'student.id',
          'studentId',
        )
        .addSelect(
          'employment.status',
          'status',
        )
        .addSelect(
          'employment.source',
          'source',
        )
        .getRawMany<{
          studentId: string;
          status: string;
          source: string;
        }>(),

      manager
        .getRepository(StudentBusiness)
        .createQueryBuilder('business')
        .innerJoin(
          'business.student',
          'student',
        )
        .select(
          'student.id',
          'studentId',
        )
        .addSelect(
          'business.status',
          'status',
        )
        .addSelect(
          'business.source',
          'source',
        )
        .getRawMany<{
          studentId: string;
          status: string;
          source: string;
        }>(),

      manager
        .getRepository(StudentBusinessSupport)
        .createQueryBuilder('support')
        .select(
          'support.status',
          'status',
        )
        .addSelect(
          'COUNT(*)',
          'count',
        )
        .groupBy(
          'support.status',
        )
        .getRawMany<{
          status: string;
          count: string;
        }>(),

      manager
        .getRepository(StudentFollowUp)
        .createQueryBuilder('followUp')
        .select(
          'followUp.status',
          'status',
        )
        .addSelect(
  `TO_CHAR("followUp"."scheduledOn", 'YYYY-MM-DD')`,
  'scheduledOn',
)
        .addSelect(
          'COUNT(*)',
          'count',
        )
        .groupBy(
          'followUp.status',
        )
        .addGroupBy(
          'followUp.scheduledOn',
        )
        .getRawMany<{
          status: string;
          scheduledOn: string;
          count: string;
        }>(),

      manager
        .getRepository(CourseEnrollment)
        .createQueryBuilder('enrollment')
        .where(
          'enrollment.status = :status',
          { status: 'COMPLETED' },
        )
        .andWhere(
          'enrollment."completedOn" IS NOT NULL',
        )
        .andWhere(`
          EXISTS (
            SELECT 1
            FROM course_final_results fr
            WHERE fr.enrollment_id = enrollment.id
              AND fr.status = 'PASSED'
              AND fr."attemptNumber" = (
                SELECT MAX(latest."attemptNumber")
                FROM course_final_results latest
                WHERE latest.enrollment_id =
                  enrollment.id
              )
          )
        `)
        .andWhere(`
          NOT EXISTS (
            SELECT 1
            FROM student_certificates certificate
            WHERE certificate.enrollment_id =
              enrollment.id
          )
        `)
        .getCount(),
    ]);

    // =====================================
    // ACADEMIC ANALYTICS
    // =====================================

    const passedEnrollments =
      finalResults.filter(
        (result) =>
          result.status ===
          CourseFinalResultStatus.PASSED,
      ).length;

    const failedEnrollments =
      finalResults.filter(
        (result) =>
          result.status ===
          CourseFinalResultStatus.FAILED,
      ).length;

    const evaluatedEnrollments =
      passedEnrollments +
      failedEnrollments;

    const passRate =
      evaluatedEnrollments > 0
        ? Math.round(
            (
              passedEnrollments /
              evaluatedEnrollments
            ) * 10000,
          ) / 100
        : null;

    const completedEvaluated =
      finalResults.filter(
        (result) =>
          result.enrollment.status ===
          'COMPLETED',
      ).length;

    const completedNotEvaluated =
      Math.max(
        0,
        completedEnrollments -
          completedEvaluated,
      );

    // =====================================
    // CERTIFICATE ANALYTICS
    // =====================================

    const certificateCount = (
      status: CertificateStatus,
    ) =>
      certificateRows
        .filter(
          (item) =>
            item.status === status,
        )
        .reduce(
          (sum, item) =>
            sum + Number(item.count),
          0,
        );

    const issuedCertificates =
      certificateCount(
        CertificateStatus.ISSUED,
      );

    const revokedCertificates =
      certificateCount(
        CertificateStatus.REVOKED,
      );

    // =====================================
    // EMPLOYMENT ANALYTICS
    // =====================================

    const activeEmploymentRows =
      employmentRows.filter(
        (item) =>
          item.status ===
          EmploymentStatus.WORKING,
      );

    const employedStudentIds =
      new Set(
        activeEmploymentRows.map(
          (item) => item.studentId,
        ),
      );

    const everEmployedStudentIds =
      new Set(
        employmentRows.map(
          (item) => item.studentId,
        ),
      );

    const academyPlacedStudentIds =
      new Set(
        employmentRows
          .filter(
            (item) =>
              item.source ===
              EmploymentSource.ACADEMY_PLACEMENT,
          )
          .map(
            (item) => item.studentId,
          ),
      );

    const academyReferredStudentIds =
      new Set(
        employmentRows
          .filter(
            (item) =>
              item.source ===
              EmploymentSource.ACADEMY_REFERRAL,
          )
          .map(
            (item) => item.studentId,
          ),
      );

    // =====================================
    // BUSINESS ANALYTICS
    // =====================================

    const activeBusinessRows =
      businessRows.filter(
        (item) =>
          item.status ===
          BusinessStatus.ACTIVE,
      );

    const businessOwnerIds =
      new Set(
        activeBusinessRows.map(
          (item) => item.studentId,
        ),
      );

    const academySupportedBusinessRows =
      businessRows.filter(
        (item) =>
          item.source ===
          BusinessSource.ACADEMY_SUPPORTED,
      );

    const academySupportedOwnerIds =
      new Set(
        academySupportedBusinessRows.map(
          (item) => item.studentId,
        ),
      );

    const activeCareerStudentIds =
      new Set([
        ...employedStudentIds,
        ...businessOwnerIds,
      ]);

    const employedAndBusinessOwner =
      [...employedStudentIds].filter(
        (id) => businessOwnerIds.has(id),
      ).length;

    // =====================================
    // BUSINESS SUPPORT ANALYTICS
    // =====================================

    const supportCount = (
      status: BusinessSupportStatus,
    ) =>
      supportRows
        .filter(
          (item) =>
            item.status === status,
        )
        .reduce(
          (sum, item) =>
            sum + Number(item.count),
          0,
        );

    const requestedSupports =
      supportCount(
        BusinessSupportStatus.REQUESTED,
      );

    const inProgressSupports =
      supportCount(
        BusinessSupportStatus.IN_PROGRESS,
      );

    const completedSupports =
      supportCount(
        BusinessSupportStatus.COMPLETED,
      );

    const cancelledSupports =
      supportCount(
        BusinessSupportStatus.CANCELLED,
      );

    // =====================================
    // FOLLOW-UP ANALYTICS
    // =====================================

    const pendingFollowUpRows =
      followUpRows.filter(
        (item) =>
          item.status ===
          FollowUpStatus.PENDING,
      );

    const sumFollowUps = (
      rows: Array<{ count: string }>,
    ) =>
      rows.reduce(
        (sum, item) =>
          sum + Number(item.count),
        0,
      );

    const pendingFollowUps =
      sumFollowUps(
        pendingFollowUpRows,
      );

    const todayFollowUps =
      sumFollowUps(
        pendingFollowUpRows.filter(
          (item) =>
            item.scheduledOn === today,
        ),
      );

    const overdueFollowUps =
      sumFollowUps(
        pendingFollowUpRows.filter(
          (item) =>
            item.scheduledOn < today,
        ),
      );

    const upcomingFollowUps =
      sumFollowUps(
        pendingFollowUpRows.filter(
          (item) =>
            item.scheduledOn > today,
        ),
      );

    const completedFollowUps =
      sumFollowUps(
        followUpRows.filter(
          (item) =>
            item.status ===
            FollowUpStatus.COMPLETED,
        ),
      );

    const cancelledFollowUps =
      sumFollowUps(
        followUpRows.filter(
          (item) =>
            item.status ===
            FollowUpStatus.CANCELLED,
        ),
      );

    // =====================================
    // DASHBOARD RESPONSE
    // =====================================

    return {
      generatedAt:
        new Date().toISOString(),

      reportDate:
        today,

      students: {
        totalStudents,

        studentsWithActiveCareer:
          activeCareerStudentIds.size,

        employedStudents:
          employedStudentIds.size,

        activeBusinessOwners:
          businessOwnerIds.size,

        employedAndBusinessOwner,

        studentsWithoutActiveCareerRecord:
          Math.max(
            0,
            totalStudents -
              activeCareerStudentIds.size,
          ),
      },

      academics: {
        completedEnrollments,

        evaluatedEnrollments,

        passedEnrollments,

        failedEnrollments,

        completedNotEvaluated,

        passRate,
      },

      certificates: {
        totalCertificateRecords:
          issuedCertificates +
          revokedCertificates,

        issuedCertificates,

        revokedCertificates,

        eligibleCertificates,
      },

      employment: {
        totalEmploymentRecords:
          employmentRows.length,

        activeEmploymentRecords:
          activeEmploymentRows.length,

        endedEmploymentRecords:
          employmentRows.length -
          activeEmploymentRows.length,

        currentlyEmployedStudents:
          employedStudentIds.size,

        everEmployedStudents:
          everEmployedStudentIds.size,

        academyPlacedStudents:
          academyPlacedStudentIds.size,

        academyReferredStudents:
          academyReferredStudentIds.size,
      },

      businesses: {
        totalBusinessRecords:
          businessRows.length,

        activeBusinesses:
          activeBusinessRows.length,

        activeBusinessOwners:
          businessOwnerIds.size,

        planningBusinesses:
          businessRows.filter(
            (item) =>
              item.status ===
              BusinessStatus.PLANNING,
          ).length,

        onHoldBusinesses:
          businessRows.filter(
            (item) =>
              item.status ===
              BusinessStatus.ON_HOLD,
          ).length,

        closedBusinesses:
          businessRows.filter(
            (item) =>
              item.status ===
              BusinessStatus.CLOSED,
          ).length,

        academySupportedBusinesses:
          academySupportedBusinessRows.length,

        academySupportedBusinessOwners:
          academySupportedOwnerIds.size,
      },

      businessSupport: {
        totalSupportRecords:
          requestedSupports +
          inProgressSupports +
          completedSupports +
          cancelledSupports,

        requestedSupports,

        inProgressSupports,

        pendingSupports:
          requestedSupports +
          inProgressSupports,

        completedSupports,

        cancelledSupports,
      },

      followUps: {
        totalFollowUps:
          pendingFollowUps +
          completedFollowUps +
          cancelledFollowUps,

        pendingFollowUps,

        todayFollowUps,

        overdueFollowUps,

        upcomingFollowUps,

        completedFollowUps,

        cancelledFollowUps,
      },
    };
  }

  // =====================================
  // DASHBOARD FOLLOW-UP ALERTS
  // =====================================

  async getFollowUpAlerts(
    query: FollowUpQueryDto,
  ) {
    const today = this.today();

    const builder = this.dataSource
      .getRepository(StudentFollowUp)
      .createQueryBuilder('followUp')
      .innerJoinAndSelect(
        'followUp.student',
        'student',
      )
      .where(
        'followUp.status = :status',
        {
          status: FollowUpStatus.PENDING,
        },
      )
      .andWhere(
        'followUp.scheduledOn <= :today',
        { today },
      );

    if (query.studentId) {
      builder.andWhere(
        'student.id = :studentId',
        { studentId: query.studentId },
      );
    }

    if (query.assignedToId) {
      builder.andWhere(
        'followUp.assignedToId = :assignedToId',
        {
          assignedToId: query.assignedToId,
        },
      );
    }

    if (query.priority) {
      builder.andWhere(
        'followUp.priority = :priority',
        { priority: query.priority },
      );
    }

    if (query.followUpType) {
      builder.andWhere(
        'followUp.followUpType = :followUpType',
        {
          followUpType: query.followUpType,
        },
      );
    }

    if (query.scheduleFilter === 'TODAY') {
      builder.andWhere(
        'followUp.scheduledOn = :today',
        { today },
      );
    }

    if (query.scheduleFilter === 'OVERDUE') {
      builder.andWhere(
        'followUp.scheduledOn < :today',
        { today },
      );
    }

    if (
      query.scheduleFilter === 'UPCOMING'
    ) {
      throw new BadRequestException(
        'Follow-up alerts only include today and overdue records',
      );
    }

    if (
      query.status &&
      query.status !== FollowUpStatus.PENDING
    ) {
      throw new BadRequestException(
        'Follow-up alerts only include pending records',
      );
    }

    this.applySearch(
      builder,
      query.search,
      [
        'student.fullName',
        'student.studentId',
        'student.phone',
        'followUp.title',
      ],
    );

    this.applyDateFilter(
      builder,
      'followUp.scheduledOn',
      query,
    );

    builder
      .orderBy(
        'followUp.scheduledOn',
        'ASC',
      )
      .addOrderBy(
        'followUp.priority',
        'DESC',
      )
      .addOrderBy(
        'followUp.id',
        'DESC',
      );

    const result = await this.paginate(
      builder,
      query,
    );

    return {
      ...result,

      reportDate: today,

      data: result.data.map(
        (followUp) => ({
          ...followUp,

          alertType:
            followUp.scheduledOn < today
              ? 'OVERDUE'
              : 'TODAY',
        }),
      ),
    };
  }





}

