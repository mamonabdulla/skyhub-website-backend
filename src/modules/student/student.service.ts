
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

import { Student } from './entities/student.entity';
import { StudentEducation } from './entities/student-education.entity';
import { StudentDocument } from './entities/student-document.entity';
import { StudentActivity } from './entities/student-activity.entity';
import { AdmissionApplication } from '../admission/entities/admission-application.entity';
import { User } from '../user/entities/user.entity';

import { StudentQueryDto } from './dto/student-query.dto';
import { UpdateStudentDto } from './dto/update-student.dto';
import {
  CreateStudentEducationDto,
  UpdateStudentEducationDto,
} from './dto/student-education.dto';

@Injectable()
export class StudentService {
  constructor(
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,

    @InjectRepository(StudentEducation)
    private readonly educationRepository:
      Repository<StudentEducation>,

    @InjectRepository(StudentDocument)
    private readonly documentRepository:
      Repository<StudentDocument>,

    @InjectRepository(StudentActivity)
    private readonly activityRepository:
      Repository<StudentActivity>,

    @InjectRepository(AdmissionApplication)
    private readonly admissionRepository:
      Repository<AdmissionApplication>,

    private readonly dataSource: DataSource,
  ) {}

  private normalizePhone(value: string): string {
    return value.replace(/[\s()-]/g, '');
  }

  private normalizeEmail(
    value?: string | null,
  ): string | null {
    return value?.trim().toLowerCase() || null;
  }

  private async ensureStudent(
    id: string,
  ): Promise<Student> {
    const student = await this.studentRepository.findOne({
      where: { id },
    });

    if (!student) {
      throw new NotFoundException('Student not found');
    }

    return student;
  }

  // =====================================
  // STUDENT LIST
  // =====================================

  async findAll(query: StudentQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const builder = this.studentRepository
      .createQueryBuilder('student');

    if (query.search?.trim()) {
      const search = `%${query.search.trim()}%`;

      builder.andWhere(
        `(
          student.studentId ILIKE :search
          OR student.fullName ILIKE :search
          OR student.phone ILIKE :search
          OR student.email ILIKE :search
        )`,
        { search },
      );
    }

    const [students, total] = await builder
      .orderBy('student.createdAt', 'DESC')
      .addOrderBy('student.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data: students,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // =====================================
  // COMPLETE STUDENT PROFILE
  // =====================================

  async findOne(id: string) {
    const student = await this.ensureStudent(id);

    const [
      educations,
      documents,
      applications,
      activities,
    ] = await Promise.all([
      this.educationRepository.find({
        where: { student: { id } },
        order: { createdAt: 'DESC' },
      }),

      this.documentRepository.find({
        where: { student: { id } },
        order: { createdAt: 'DESC' },
      }),

      this.admissionRepository.find({
        where: { student: { id } },
        order: { createdAt: 'DESC' },
      }),

      this.activityRepository.find({
        where: { student: { id } },
        order: { createdAt: 'DESC' },
      }),
    ]);

    const safeDocuments = documents.map(
      ({ storageKey, ...document }) => document,
    );

    return {
      student,
      educations,
      documents: safeDocuments,
      applications,
      activities,
    };
  }

  // =====================================
  // STUDENT ACTIVITY TIMELINE
  // =====================================

  async findActivities(id: string) {
    await this.ensureStudent(id);

    return this.activityRepository.find({
      where: { student: { id } },
      order: { createdAt: 'DESC' },
    });
  }

  // =====================================
  // UPDATE STUDENT PROFILE
  // =====================================

  async update(
    id: string,
    dto: UpdateStudentDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const student = await manager.findOne(Student, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!student) {
          throw new NotFoundException('Student not found');
        }

        const changes: string[] = [];

        for (const [key, value] of Object.entries(dto)) {
          if (value === undefined) continue;

          if (key === 'phone' && typeof value === 'string') {
            const normalized = this.normalizePhone(value);

            if (student.phone !== normalized) {
              student.phone = normalized;
              changes.push('phone');
            }
            continue;
          }

          if (key === 'email') {
            const normalized = this.normalizeEmail(
              value as string | null,
            );

            if (student.email !== normalized) {
              student.email = normalized;
              changes.push('email');
            }
            continue;
          }

          const current = (student as any)[key];

          if (current !== value) {
            (student as any)[key] =
              typeof value === 'string'
                ? value.trim()
                : value;

            changes.push(key);
          }
        }

        if (changes.length === 0) {
          return {
            message: 'No changes detected',
            student,
          };
        }

        if (!student.fullName.trim()) {
          throw new BadRequestException(
            'Student name cannot be empty',
          );
        }

        const duplicateQuery = manager
          .getRepository(Student)
          .createQueryBuilder('student')
          .where('student.id != :id', { id })
          .andWhere(
            '(student.phone = :phone)',
            { phone: student.phone },
          );

        if (student.email) {
          duplicateQuery.orWhere(
            `(
              student.id != :id
              AND LOWER(student.email) = :email
            )`,
            {
              id,
              email: student.email,
            },
          );
        }

        const duplicate = await duplicateQuery.getOne();

        if (duplicate) {
          throw new ConflictException(
            'Another student profile has the same phone or email',
          );
        }

        await manager.save(Student, student);

        const activity = manager.create(
          StudentActivity,
          {
            student,
            application: null,
            activityType: 'STUDENT_PROFILE_UPDATED',
            description: 'Student profile information updated',
            metadata: {
              changedFields: changes,
            },
            performedBy: { id: actorId } as User,
          },
        );

        await manager.save(StudentActivity, activity);

        return {
          message: 'Student profile updated successfully',
          student,
        };
      },
    );
  }

  // =====================================
  // EDUCATIONAL RECORDS
  // =====================================

  async findEducations(studentId: string) {
    await this.ensureStudent(studentId);

    return this.educationRepository.find({
      where: {
        student: { id: studentId },
      },
      order: { createdAt: 'DESC' },
    });
  }

  // =====================================
  // ADD EDUCATION
  // =====================================

  async createEducation(
    studentId: string,
    dto: CreateStudentEducationDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const student = await manager.findOneBy(
          Student,
          { id: studentId },
        );

        if (!student) {
          throw new NotFoundException('Student not found');
        }

        const education = manager.create(
          StudentEducation,
          {
            student,
            qualification: dto.qualification.trim(),
            institution: dto.institution?.trim() || null,
            boardOrUniversity:
              dto.boardOrUniversity?.trim() || null,
            subjectOrGroup:
              dto.subjectOrGroup?.trim() || null,
            passingYear: dto.passingYear || null,
            result: dto.result?.trim() || null,
          },
        );

        if (!education.qualification) {
          throw new BadRequestException(
            'Qualification is required',
          );
        }

        const savedEducation = await manager.save(
          StudentEducation,
          education,
        );

        const activity = manager.create(
          StudentActivity,
          {
            student,
            application: null,
            activityType: 'EDUCATION_ADDED',
            description: 'Educational record added',
            metadata: {
              educationId: savedEducation.id,
              qualification: savedEducation.qualification,
            },
            performedBy: { id: actorId } as User,
          },
        );

        await manager.save(StudentActivity, activity);

        return {
          message: 'Education record added successfully',
          education: savedEducation,
        };
      },
    );
  }

  // =====================================
  // UPDATE EDUCATION
  // =====================================

  async updateEducation(
    studentId: string,
    educationId: string,
    dto: UpdateStudentEducationDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const education = await manager
          .getRepository(StudentEducation)
          .createQueryBuilder('education')
          .innerJoinAndSelect('education.student', 'student')
          .where('education.id = :educationId', { educationId })
          .andWhere('student.id = :studentId', { studentId })
          .setLock('pessimistic_write', undefined, ['education'])
          .getOne();

        if (!education) {
          throw new NotFoundException(
            'Education record not found',
          );
        }

        const changedFields: string[] = [];

        for (const [key, value] of Object.entries(dto)) {
          if (value === undefined) continue;

          const normalized =
            typeof value === 'string'
              ? value.trim()
              : value;

          if ((education as any)[key] !== normalized) {
            (education as any)[key] = normalized;
            changedFields.push(key);
          }
        }

        if (changedFields.length === 0) {
          return {
            message: 'No changes detected',
            education,
          };
        }

        if (!education.qualification?.trim()) {
          throw new BadRequestException(
            'Qualification cannot be empty',
          );
        }

        await manager.save(StudentEducation, education);

        const activity = manager.create(
          StudentActivity,
          {
            student: education.student,
            application: null,
            activityType: 'EDUCATION_UPDATED',
            description: 'Educational record updated',
            metadata: {
              educationId,
              changedFields,
            },
            performedBy: { id: actorId } as User,
          },
        );

        await manager.save(StudentActivity, activity);

        return {
          message: 'Education record updated successfully',
          education,
        };
      },
    );
  }

  // =====================================
  // DELETE EDUCATION
  // =====================================

  async deleteEducation(
    studentId: string,
    educationId: string,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const education = await manager.findOne(
          StudentEducation,
          {
            where: {
              id: educationId,
              student: { id: studentId },
            },
            relations: { student: true },
          },
        );

        if (!education) {
          throw new NotFoundException(
            'Education record not found',
          );
        }

        const qualification = education.qualification;
        const student = education.student;

        await manager.remove(StudentEducation, education);

        const activity = manager.create(
          StudentActivity,
          {
            student,
            application: null,
            activityType: 'EDUCATION_DELETED',
            description: 'Educational record deleted',
            metadata: {
              educationId,
              qualification,
            },
            performedBy: { id: actorId } as User,
          },
        );

        await manager.save(StudentActivity, activity);

        return {
          message: 'Education record deleted successfully',
        };
      },
    );
  }
}
