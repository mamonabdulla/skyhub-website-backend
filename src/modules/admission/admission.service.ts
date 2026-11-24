
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  Repository,
} from 'typeorm';
import { randomUUID } from 'node:crypto';

import {
  AdmissionApplication,
  AdmissionChannel,
  AdmissionStatus,
} from './entities/admission-application.entity';

import { Student } from '../student/entities/student.entity';
import { StudentActivity } from '../student/entities/student-activity.entity';
import { User } from '../user/entities/user.entity';

import { CreateAdmissionDto } from './dto/create-admission.dto';
import { ReviewAdmissionDto } from './dto/review-admission.dto';
import { AdmissionQueryDto } from './dto/admission-query.dto';

const REVIEWABLE_STATUSES = [
  AdmissionStatus.ENQUIRY,
  AdmissionStatus.COUNSELING,
  AdmissionStatus.APPLICATION_SUBMITTED,
  AdmissionStatus.MISSING_INFORMATION,
  AdmissionStatus.ON_HOLD,
  AdmissionStatus.REJECTED,
];

@Injectable()
export class AdmissionService {
  constructor(
    @InjectRepository(AdmissionApplication)
    private readonly applicationRepository:
      Repository<AdmissionApplication>,

    private readonly dataSource: DataSource,
  ) {}

  private generateApplicationId() {
    const year = new Date().getUTCFullYear();

    return `APP-${year}-${randomUUID()
      .replace(/-/g, '')
      .slice(0, 16)
      .toUpperCase()}`;
  }

  private generateStudentId() {
    const year = new Date().getUTCFullYear();

    return `STU-${year}-${randomUUID()
      .replace(/-/g, '')
      .slice(0, 16)
      .toUpperCase()}`;
  }

  private normalizePhone(phone: string) {
    return phone.replace(/[\s()-]/g, '');
  }

  private normalizeEmail(email?: string | null) {
    return email?.trim().toLowerCase() || null;
  }

  // =====================================
  // CREATE STAFF-ASSISTED APPLICATION
  // =====================================

  async create(
    dto: CreateAdmissionDto,
    actorId: string,
  ) {
    const phone = this.normalizePhone(dto.phone);
    const email = this.normalizeEmail(dto.email);

    const application = this.applicationRepository.create({
      applicationId: this.generateApplicationId(),

      fullName: dto.fullName.trim(),
      phone,
      email,

      alternatePhone: dto.alternatePhone
        ? this.normalizePhone(dto.alternatePhone)
        : null,

      dateOfBirth: dto.dateOfBirth ?? null,
      gender: dto.gender?.trim() || null,
      address: dto.address?.trim() || null,

      educationLevel:
        dto.educationLevel?.trim() || null,

      institution: dto.institution?.trim() || null,

      preferredCourse:
        dto.preferredCourse?.trim() || null,

      referralSource:
        dto.referralSource?.trim() || null,

      channel: AdmissionChannel.STAFF_ASSISTED,
      status: AdmissionStatus.ENQUIRY,

      reviewNotes: null,
      submittedAt: null,
      approvedAt: null,
      student: null,

      assignedStaff: {
        id: actorId,
      } as User,
    });

    const saved =
      await this.applicationRepository.save(
        application,
      );

    return {
      message: 'Admission application created successfully',
      application: saved,
    };
  }

  // =====================================
  // LIST APPLICATIONS
  // =====================================

  async findAll(query: AdmissionQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const builder =
      this.applicationRepository
        .createQueryBuilder('application')
        .leftJoinAndSelect(
          'application.student',
          'student',
        );

    if (query.status) {
      builder.andWhere(
        'application.status = :status',
        { status: query.status },
      );
    }

    if (query.channel) {
      builder.andWhere(
        'application.channel = :channel',
        { channel: query.channel },
      );
    }

    if (query.search?.trim()) {
      const search = `%${query.search.trim()}%`;

      builder.andWhere(
        `(
          application.fullName ILIKE :search
          OR application.phone ILIKE :search
          OR application.email ILIKE :search
          OR application.applicationId ILIKE :search
        )`,
        { search },
      );
    }

    const [data, total] =
      await builder
        .orderBy('application.createdAt', 'DESC')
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
  // SINGLE APPLICATION
  // =====================================

  async findOne(id: string) {
    const application =
      await this.applicationRepository.findOne({
        where: { id },
        relations: {
          student: true,
        },
      });

    if (!application) {
      throw new NotFoundException(
        'Admission application not found',
      );
    }

    return application;
  }

  // =====================================
  // REVIEW APPLICATION
  // =====================================

  async review(
    id: string,
    dto: ReviewAdmissionDto,
  ) {
    if (!REVIEWABLE_STATUSES.includes(dto.status)) {
      throw new BadRequestException(
        'Use the dedicated approval endpoint to approve an application. Enrollment is managed separately.',
      );
    }

    return this.dataSource.transaction(
      async (manager) => {
        const application =
          await manager.findOne(
            AdmissionApplication,
            {
              where: { id },
              lock: { mode: 'pessimistic_write' },
            },
          );

        if (!application) {
          throw new NotFoundException(
            'Admission application not found',
          );
        }

        if (
          application.status ===
            AdmissionStatus.APPROVED ||
          application.status ===
            AdmissionStatus.ENROLLED
        ) {
          throw new ConflictException(
            'Approved or enrolled applications cannot be reviewed again',
          );
        }

        if (
          application.status === AdmissionStatus.REJECTED &&
          dto.status !== AdmissionStatus.REJECTED
        ) {
          throw new ConflictException(
            'Rejected applications cannot be reopened through this endpoint',
          );
        }

        if (
          dto.status ===
            AdmissionStatus.MISSING_INFORMATION ||
          dto.status === AdmissionStatus.ON_HOLD ||
          dto.status === AdmissionStatus.REJECTED
        ) {
          if (!dto.reviewNotes?.trim()) {
            throw new BadRequestException(
              'Review notes are required for this status',
            );
          }
        }

        application.status = dto.status;

        if (dto.reviewNotes !== undefined) {
          application.reviewNotes =
            dto.reviewNotes.trim() || null;
        }

        if (
          dto.status ===
            AdmissionStatus.APPLICATION_SUBMITTED &&
          !application.submittedAt
        ) {
          application.submittedAt = new Date();
        }

        await manager.save(application);

        return {
          message: 'Application review updated successfully',
          application,
        };
      },
    );
  }

  // =====================================
  // APPROVE APPLICATION
  // =====================================

  async approve(id: string, actorId: string) {
    return this.dataSource.transaction(
      async (manager) => {
        const application =
          await manager.findOne(
            AdmissionApplication,
            {
              where: { id },
              lock: { mode: 'pessimistic_write' },
            },
          );

        if (!application) {
          throw new NotFoundException(
            'Admission application not found',
          );
        }

        if (
          application.status !==
          AdmissionStatus.APPLICATION_SUBMITTED
        ) {
          throw new BadRequestException(
            'Only submitted applications can be approved',
          );
        }

        const phone = this.normalizePhone(
          application.phone,
        );

        const email = this.normalizeEmail(
          application.email,
        );

        // Serialize approvals involving the same
        // phone or email to avoid duplicate students.
        const lockKeys = [
          `student-phone:${phone}`,
          ...(email ? [`student-email:${email}`] : []),
        ].sort();

        for (const key of lockKeys) {
          await manager.query(
            'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
            [key],
          );
        }

        const existingStudentQuery =
          manager
            .getRepository(Student)
            .createQueryBuilder('student')
            .where('student.phone = :phone', {
              phone,
            });

        if (email) {
          existingStudentQuery.orWhere(
            'LOWER(student.email) = :email',
            { email },
          );
        }

        const existingStudent =
          await existingStudentQuery.getOne();

        if (existingStudent) {
          throw new ConflictException(
            'A matching student profile already exists. Verify the identity and resolve the duplicate before approval.',
          );
        }

        const student = manager.create(Student, {
          studentId: this.generateStudentId(),
          fullName: application.fullName.trim(),
          phone,
          email,

          alternatePhone:
            application.alternatePhone,

          dateOfBirth:
            application.dateOfBirth,

          gender: application.gender,

          presentAddress: application.address,
          permanentAddress: null,

          guardianName: null,
          guardianPhone: null,
          emergencyContact: null,
          photo: null,
          isActive: true,
        });

        const savedStudent =
          await manager.save(Student, student);

        application.student = savedStudent;
        application.status =
          AdmissionStatus.APPROVED;
        application.approvedAt = new Date();

        if (!application.submittedAt) {
          application.submittedAt = new Date();
        }

        await manager.save(
          AdmissionApplication,
          application,
        );

        const activity = manager.create(
          StudentActivity,
          {
            student: savedStudent,
            application,
            activityType: 'ADMISSION_APPROVED',
            description:
              'Admission application approved and student profile created',
            metadata: {
              applicationId:
                application.applicationId,
              studentId: savedStudent.studentId,
            },
            performedBy: {
              id: actorId,
            } as User,
          },
        );

        await manager.save(
          StudentActivity,
          activity,
        );

        return {
          message: 'Admission approved successfully',
          applicationId: application.applicationId,
          student: {
            id: savedStudent.id,
            studentId: savedStudent.studentId,
            fullName: savedStudent.fullName,
          },
        };
      },
    );
  }
}
