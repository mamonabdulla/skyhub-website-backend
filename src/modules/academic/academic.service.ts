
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
  Repository,
} from 'typeorm';

import {
  BatchStatus,
  CourseBatch,
} from '../course/entities/course-batch.entity';

import {
  CourseEnrollment,
  EnrollmentStatus,
} from '../course/entities/course-enrollment.entity';

import { Student } from '../student/entities/student.entity';

import {
  AcademicAssessment,
  AcademicAssessmentStatus,
  AcademicAssessmentType,
} from './entities/academic-assessment.entity';

import {
  AcademicAssessmentResult,
  AcademicResultStatus,
} from './entities/academic-assessment-result.entity';

import {
  CourseFinalResult,
  CourseFinalResultStatus,
} from './entities/course-final-result.entity';

import {
  AcademicAssessmentQueryDto,
  CreateAcademicAssessmentDto,
  SaveAcademicResultsDto,
  StudentAcademicReportQueryDto,
  UpdateAcademicAssessmentDto,
} from './dto/academic.dto';

// =====================================
// RESULT SUMMARY TYPE
// =====================================

type ResultSummary = {
  graded: number;
  absent: number;
  excused: number;
  passed: number;
  failed: number;
  totalMarks: number;
  totalMaxMarks: number;
};

@Injectable()
export class AcademicService {
  constructor(
    @InjectRepository(AcademicAssessment)
    private readonly assessments:
      Repository<AcademicAssessment>,

    @InjectRepository(AcademicAssessmentResult)
    private readonly results:
      Repository<AcademicAssessmentResult>,

    @InjectRepository(CourseBatch)
    private readonly batches:
      Repository<CourseBatch>,

    @InjectRepository(CourseEnrollment)
    private readonly enrollments:
      Repository<CourseEnrollment>,

    @InjectRepository(Student)
    private readonly students:
      Repository<Student>,

    private readonly dataSource: DataSource,
  ) {}

  // =====================================
  // COMMON HELPERS
  // =====================================

  private async assessmentOr404(
    id: string,
    manager?: EntityManager,
  ): Promise<AcademicAssessment> {
    const repository = manager
      ? manager.getRepository(AcademicAssessment)
      : this.assessments;

    const assessment = await repository.findOne({
      where: { id },
      relations: {
        batch: {
          course: true,
        },
      },
    });

    if (!assessment) {
      throw new NotFoundException(
        'Academic assessment not found',
      );
    }

    return assessment;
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

  private validateDate(
    value: string | null | undefined,
  ): void {
    if (!value) return;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new BadRequestException(
        'Invalid assessment date format',
      );
    }

    const [year, month, day] =
      value.split('-').map(Number);

    const parsed = new Date(
      Date.UTC(year, month - 1, day),
    );

    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() + 1 !== month ||
      parsed.getUTCDate() !== day
    ) {
      throw new BadRequestException(
        'Invalid assessment date',
      );
    }
  }
private calculateFinalPassMarks(
    maxMarks: number,
  ): number {
    const maxMarksInCents = Math.round(
      maxMarks * 100,
    );

    return (
      Math.ceil((maxMarksInCents * 40) / 100) / 100
    );
  }

  private validateMarksConfiguration(
    maxMarks: number,
    passMarks: number,
  ): void {
    if (
      !Number.isFinite(maxMarks) ||
      maxMarks <= 0
    ) {
      throw new BadRequestException(
        'Maximum marks must be greater than zero',
      );
    }

    if (
      !Number.isFinite(passMarks) ||
      passMarks < 0 ||
      passMarks > maxMarks
    ) {
      throw new BadRequestException(
        'Pass marks must be between zero and maximum marks',
      );
    }
  }

  private async generateFinalResults(
    assessment: AcademicAssessment,
    actorId: string,
    manager: EntityManager,
  ): Promise<void> {
    if (
      assessment.type !== AcademicAssessmentType.FINAL ||
      assessment.status !== AcademicAssessmentStatus.CLOSED
    ) {
      return;
    }

    const finalResultRepository =
      manager.getRepository(CourseFinalResult);

    const assessmentResults =
      await manager.getRepository(AcademicAssessmentResult).find({
        where: {
          assessment: { id: assessment.id },
          status: AcademicResultStatus.GRADED,
        },
        relations: {
          enrollment: true,
        },
      });

    assessmentResults.sort((a, b) =>
      a.enrollment.id.localeCompare(b.enrollment.id),
    );

    const maxMarks = Number(assessment.maxMarks);

    const passMarks =
      this.calculateFinalPassMarks(maxMarks);

    this.validateMarksConfiguration(
      maxMarks,
      passMarks,
    );

    if (Number(assessment.passMarks) !== passMarks) {
      throw new ConflictException(
        'Final assessment must have 40% pass marks',
      );
    }

    for (const result of assessmentResults) {
      if (result.marksObtained === null) {
        throw new BadRequestException(
          'Graded final result must contain marks',
        );
      }

      const enrollment = await manager
        .getRepository(CourseEnrollment)
        .createQueryBuilder('enrollment')
        .where('enrollment.id = :id', {
          id: result.enrollment.id,
        })
        .setLock('pessimistic_write')
        .getOne();

      if (!enrollment) {
        throw new NotFoundException(
          'Course enrollment not found',
        );
      }

      const existing = await finalResultRepository.findOne({
        where: {
          assessmentResult: { id: result.id },
        },
      });

      if (existing) {
        continue;
      }

      const previousResult =
        await finalResultRepository.findOne({
          where: {
            enrollment: { id: enrollment.id },
          },
          order: {
            attemptNumber: 'DESC',
          },
        });

      if (
        previousResult?.status ===
        CourseFinalResultStatus.PASSED
      ) {
        throw new ConflictException(
          'Student has already passed this course enrollment',
        );
      }

      const marksObtained = Number(result.marksObtained);

      if (
        !Number.isFinite(marksObtained) ||
        marksObtained < 0 ||
        marksObtained > maxMarks
      ) {
        throw new BadRequestException(
          'Invalid final examination marks',
        );
      }

      const status =
        marksObtained >= passMarks
          ? CourseFinalResultStatus.PASSED
          : CourseFinalResultStatus.FAILED;

      const finalResult =
        finalResultRepository.create({
          enrollment,
          assessmentResult: result,

          attemptNumber:
            (previousResult?.attemptNumber ?? 0) + 1,

          maxMarks,
          passMarks,
          marksObtained,
          status,

          examDate: assessment.assessmentDate,
          feedback: result.feedback,
          finalizedById: actorId,
        });

      await finalResultRepository.save(finalResult);
    }
  }

  private isEligibleForMarksEntry(
    enrollment: CourseEnrollment,
    assessment: AcademicAssessment,
  ): boolean {
    if (
      enrollment.status === EnrollmentStatus.ACTIVE
    ) {
      return true;
    }

    return (
      assessment.type === AcademicAssessmentType.FINAL &&
      enrollment.status === EnrollmentStatus.COMPLETED
    );
  }

  private percentage(
    obtained: number,
    maximum: number,
  ): number | null {
    if (maximum <= 0) return null;

    return (
      Math.round(
        (obtained / maximum) * 10000,
      ) / 100
    );
  }

  private emptySummary(): ResultSummary {
    return {
      graded: 0,
      absent: 0,
      excused: 0,
      passed: 0,
      failed: 0,
      totalMarks: 0,
      totalMaxMarks: 0,
    };
  }

  private addResultToSummary(
    summary: ResultSummary,
    result: AcademicAssessmentResult,
  ): void {
    if (
      result.status === AcademicResultStatus.ABSENT
    ) {
      summary.absent++;
      return;
    }

    if (
      result.status === AcademicResultStatus.EXCUSED
    ) {
      summary.excused++;
      return;
    }

    if (
      result.status !== AcademicResultStatus.GRADED ||
      result.marksObtained === null
    ) {
      return;
    }

    summary.graded++;

    const obtained = Number(
      result.marksObtained,
    );

    const maximum = Number(
      result.assessment.maxMarks,
    );

    const passing = Number(
      result.assessment.passMarks,
    );

    summary.totalMarks += obtained;
    summary.totalMaxMarks += maximum;

    if (obtained >= passing) {
      summary.passed++;
    } else {
      summary.failed++;
    }
  }

  private formatSummary(
    summary: ResultSummary,
  ) {
    return {
      ...summary,

      totalMarks:
        Math.round(summary.totalMarks * 100) / 100,

      totalMaxMarks:
        Math.round(summary.totalMaxMarks * 100) / 100,

      percentage: this.percentage(
        summary.totalMarks,
        summary.totalMaxMarks,
      ),
    };
  }

  private formatResult(
    result: AcademicAssessmentResult,
  ) {
    const obtained =
      result.marksObtained === null
        ? null
        : Number(result.marksObtained);

    const maximum = Number(
      result.assessment.maxMarks,
    );

    const passing = Number(
      result.assessment.passMarks,
    );

    const graded =
      result.status === AcademicResultStatus.GRADED &&
      obtained !== null;

    return {
      id: result.id,

      enrollmentId: result.enrollment.id,

      status: result.status,

      marksObtained: obtained,

      maxMarks: maximum,

      passMarks: passing,

      percentage: graded
        ? this.percentage(obtained, maximum)
        : null,

      passed: graded
        ? obtained >= passing
        : null,

      feedback: result.feedback,

      gradedById: result.gradedById,

      gradedAt: result.gradedAt,

      updatedAt: result.updatedAt,
    };
  }

  // =====================================
  // CREATE ASSESSMENT
  // =====================================

  async createAssessment(
    dto: CreateAcademicAssessmentDto,
    actorId: string,
  ) {
    const batch = await this.batchOr404(
      dto.batchId,
    );

    if (
      batch.status === BatchStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'Cannot create assessment for a cancelled batch',
      );
    }

    this.validateDate(dto.assessmentDate);

    const maxMarks = Number(dto.maxMarks);

const passMarks =
  dto.type === AcademicAssessmentType.FINAL
    ? this.calculateFinalPassMarks(maxMarks)
    : Number(dto.passMarks ?? 0);

    this.validateMarksConfiguration(
      maxMarks,
      passMarks,
    );

    const title = dto.title.trim();

    if (title.length < 2) {
      throw new BadRequestException(
        'Assessment title is too short',
      );
    }

    const assessment = this.assessments.create({
      batch,

      title,

      type: dto.type,

      description:
        dto.description?.trim() || null,

      assessmentDate:
        dto.assessmentDate ?? null,

      maxMarks,

      passMarks,

      status: AcademicAssessmentStatus.DRAFT,

      createdById: actorId,
    });

    return this.assessments.save(
      assessment,
    );
  }

  // =====================================
  // LIST ASSESSMENTS
  // =====================================

  async listAssessments(
    query: AcademicAssessmentQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.assessments
      .createQueryBuilder('assessment')
      .innerJoinAndSelect(
        'assessment.batch',
        'batch',
      )
      .innerJoinAndSelect(
        'batch.course',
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

    if (query.batchId) {
      qb.andWhere(
        'batch.id = :batchId',
        {
          batchId: query.batchId,
        },
      );
    }

    if (query.type) {
      qb.andWhere(
        'assessment.type = :type',
        {
          type: query.type,
        },
      );
    }

    if (query.status) {
      qb.andWhere(
        'assessment.status = :status',
        {
          status: query.status,
        },
      );
    }

    const [data, total] = await qb
      .orderBy(
        'assessment.assessmentDate',
        'DESC',
        'NULLS LAST',
      )
      .addOrderBy(
        'assessment.createdAt',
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
  // GET ASSESSMENT
  // =====================================

  async getAssessment(id: string) {
    return this.assessmentOr404(id);
  }

  // =====================================
  // UPDATE / PUBLISH / CLOSE ASSESSMENT
  // =====================================

  async updateAssessment(
    id: string,
    dto: UpdateAcademicAssessmentDto,
    actorId: string,
  ) {
    return this.dataSource.transaction(
      async (manager) => {
        const repository = manager.getRepository(
          AcademicAssessment,
        );

        const assessment = await repository
          .createQueryBuilder('assessment')
          .where(
            'assessment.id = :id',
            { id },
          )
          .setLock('pessimistic_write')
          .getOne();

        if (!assessment) {
          throw new NotFoundException(
            'Academic assessment not found',
          );
        }

        if (
          assessment.status ===
          AcademicAssessmentStatus.CLOSED
        ) {
          throw new BadRequestException(
            'Closed assessments cannot be edited',
          );
        }

        // Published assessments have locked
        // configuration. They may only be closed.

        const hasDetailsChange =
          dto.title !== undefined ||
          dto.type !== undefined ||
          dto.description !== undefined ||
          dto.assessmentDate !== undefined ||
          dto.maxMarks !== undefined ||
          dto.passMarks !== undefined;

        if (
          assessment.status ===
            AcademicAssessmentStatus.PUBLISHED &&
          hasDetailsChange
        ) {
          throw new BadRequestException(
            'Published assessment configuration cannot be changed',
          );
        }

        // Allowed status transitions:
        // DRAFT -> PUBLISHED -> CLOSED

        if (
          dto.status !== undefined &&
          dto.status !== assessment.status
        ) {
          const allowed =
            (assessment.status ===
              AcademicAssessmentStatus.DRAFT &&
              dto.status ===
                AcademicAssessmentStatus.PUBLISHED) ||
            (assessment.status ===
              AcademicAssessmentStatus.PUBLISHED &&
              dto.status ===
                AcademicAssessmentStatus.CLOSED);

          if (!allowed) {
            throw new BadRequestException(
              'Invalid assessment status transition',
            );
          }
        }

        const maxMarks =
          dto.maxMarks === undefined
            ? Number(assessment.maxMarks)
            : Number(dto.maxMarks);


const assessmentType =
  dto.type ?? assessment.type;

const passMarks =
  assessmentType === AcademicAssessmentType.FINAL
    ? this.calculateFinalPassMarks(maxMarks)
    : dto.passMarks === undefined
      ? Number(assessment.passMarks)
      : Number(dto.passMarks);

this.validateMarksConfiguration(
  maxMarks,
  passMarks,
);

// Do not change marking configuration
// after results have been entered.

if (
  dto.maxMarks !== undefined ||
  dto.passMarks !== undefined ||
  assessmentType !== assessment.type ||
  passMarks !== Number(assessment.passMarks)
) {
  const existingResultCount =
    await manager.count(
      AcademicAssessmentResult,
      {
        where: {
          assessment: { id },
        },
      },
    );

  if (existingResultCount > 0) {
    throw new ConflictException(
      'Cannot change marks configuration after results have been entered',
    );
  }
}

if (dto.title !== undefined) {
  const title = dto.title.trim();

  if (title.length < 2) {
    throw new BadRequestException(
      'Assessment title is too short',
    );
  }

  assessment.title = title;
}

if (dto.type !== undefined) {
  assessment.type = dto.type;
}

if (
  dto.description !== undefined
) {
  assessment.description =
    dto.description?.trim() || null;
}

if (
  dto.assessmentDate !== undefined
) {
  this.validateDate(
    dto.assessmentDate,
  );

  assessment.assessmentDate =
    dto.assessmentDate ?? null;
}

if (
  dto.maxMarks !== undefined
) {
  assessment.maxMarks = maxMarks;
}

if (
  dto.passMarks !== undefined ||
  assessmentType === AcademicAssessmentType.FINAL
) {
  assessment.passMarks = passMarks;
}

if (dto.status !== undefined) {
  assessment.status = dto.status;
}

await repository.save(assessment);

if (
  assessment.type === AcademicAssessmentType.FINAL &&
  assessment.status === AcademicAssessmentStatus.CLOSED
) {
  await this.generateFinalResults(
    assessment,
    actorId,
    manager,
  );
}

return this.assessmentOr404(
  id,
  manager,
);
      },
    );
  }
  // =====================================
  // ASSESSMENT STUDENT ROSTER
  // =====================================

  async getAssessmentRoster(
    assessmentId: string,
  ) {
    const assessment =
      await this.assessmentOr404(
        assessmentId,
      );

    const enrollments =
      await this.enrollments.find({
        where: {
          batch: {
            id: assessment.batch.id,
          },
        },

        relations: {
          student: true,
        },

        order: {
          createdAt: 'ASC',
        },
      });

    const results =
      await this.results.find({
        where: {
          assessment: {
            id: assessmentId,
          },
        },

        relations: {
          assessment: true,
          enrollment: true,
        },
      });

    const resultMap = new Map(
      results.map((result) => [
        result.enrollment.id,
        result,
      ]),
    );

    const passedEnrollmentIds = new Set<string>();

if (
  assessment.type === AcademicAssessmentType.FINAL &&
  enrollments.length > 0
) {
  const passedResults = await this.dataSource
    .getRepository(CourseFinalResult)
    .find({
      where: {
        enrollment: {
          id: In(
            enrollments.map(
              (enrollment) => enrollment.id,
            ),
          ),
        },
        status: CourseFinalResultStatus.PASSED,
      },
      relations: {
        enrollment: true,
      },
    });

  for (const result of passedResults) {
    passedEnrollmentIds.add(
      result.enrollment.id,
    );
  }
}

const pendingFinalEnrollmentIds = new Set<string>();

if (
  assessment.type === AcademicAssessmentType.FINAL &&
  enrollments.length > 0
) {
  const pendingResults = await this.results
    .createQueryBuilder('result')
    .innerJoinAndSelect(
      'result.enrollment',
      'examEnrollment',
    )
    .innerJoin('result.assessment', 'exam')
    .where('examEnrollment.id IN (:...enrollmentIds)', {
      enrollmentIds: enrollments.map(
        (enrollment) => enrollment.id,
      ),
    })
    .andWhere('exam.type = :type', {
      type: AcademicAssessmentType.FINAL,
    })
    .andWhere('exam.id != :assessmentId', {
      assessmentId: assessment.id,
    })
    .andWhere('exam.status != :closedStatus', {
      closedStatus: AcademicAssessmentStatus.CLOSED,
    })
    .getMany();

  for (const result of pendingResults) {
    pendingFinalEnrollmentIds.add(
      result.enrollment.id,
    );
  }
}

    const students = enrollments.map(
      (enrollment) => {
        const result = resultMap.get(
          enrollment.id,
        );

        return {
          enrollmentId: enrollment.id,

          enrollmentStatus:
            enrollment.status,

          student: {
            id: enrollment.student.id,

            studentId:
              enrollment.student.studentId,

            fullName:
              enrollment.student.fullName,

            phone:
              enrollment.student.phone,
          },

canGrade:
  assessment.status !==
    AcademicAssessmentStatus.CLOSED &&
  !passedEnrollmentIds.has(enrollment.id) &&
  !pendingFinalEnrollmentIds.has(enrollment.id) &&
  (
    this.isEligibleForMarksEntry(
      enrollment,
      assessment,
    ) ||
    !!result
  ),

          result: result
            ? this.formatResult(result)
            : null,
        };
      },
    );

    return {
      assessment,

      students,

      totalStudents: students.length,

      recordedStudents:
        students.filter(
          (student) =>
            student.result !== null,
        ).length,
    };
  }

  // =====================================
  // SAVE / UPDATE STUDENT RESULTS
  // =====================================

  async saveResults(
    assessmentId: string,
    dto: SaveAcademicResultsDto,
    actorId: string,
  ) {
    const enrollmentIds = dto.results.map(
      (item) => item.enrollmentId,
    );

    if (
      new Set(enrollmentIds).size !==
      enrollmentIds.length
    ) {
      throw new BadRequestException(
        'Duplicate enrollment IDs are not allowed',
      );
    }

    await this.dataSource.transaction(
      async (manager) => {
        // Lock assessment to serialize
        // concurrent marks submissions.

        const assessmentRepository =
          manager.getRepository(
            AcademicAssessment,
          );

        const lockedAssessment =
          await assessmentRepository
            .createQueryBuilder('assessment')
            .where(
              'assessment.id = :assessmentId',
              { assessmentId },
            )
            .setLock('pessimistic_write')
            .getOne();

        if (!lockedAssessment) {
          throw new NotFoundException(
            'Academic assessment not found',
          );
        }

        if (
          lockedAssessment.status ===
          AcademicAssessmentStatus.CLOSED
        ) {
          throw new BadRequestException(
            'Cannot update results of a closed assessment',
          );
        }

        const assessment =
          await this.assessmentOr404(
            assessmentId,
            manager,
          );

        const enrollmentRepository =
          manager.getRepository(
            CourseEnrollment,
          );

        const resultRepository =
          manager.getRepository(
            AcademicAssessmentResult,
          );

        const enrollments =
          await enrollmentRepository.find({
            where: {
              id: In(enrollmentIds),
            },

            relations: {
              batch: true,
              student: true,
            },
          });

        const enrollmentMap = new Map(
          enrollments.map((enrollment) => [
            enrollment.id,
            enrollment,
          ]),
        );

        const existingResults =
          await resultRepository.find({
            where: {
              assessment: {
                id: assessmentId,
              },

              enrollment: {
                id: In(enrollmentIds),
              },
            },

            relations: {
              enrollment: true,
            },
          });

        const existingMap = new Map(
          existingResults.map((result) => [
            result.enrollment.id,
            result,
          ]),
        );

        for (const item of dto.results) {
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
            assessment.batch.id
          ) {
            throw new BadRequestException(
              `Student ${enrollment.student.studentId} does not belong to this batch`,
            );
          }

          const existing = existingMap.get(
            enrollment.id,
          );

         // New results require an eligible enrollment.
// Completed students may take FINAL assessments.
// Existing results can be corrected
// until the assessment is CLOSED.

if (
  !existing &&
  !this.isEligibleForMarksEntry(
    enrollment,
    assessment,
  )
) {
  throw new BadRequestException(
    `Student ${enrollment.student.studentId} is not eligible for this assessment`,
  );
}

if (
  assessment.type === AcademicAssessmentType.FINAL
) {
  await enrollmentRepository
    .createQueryBuilder('enrollment')
    .where('enrollment.id = :id', {
      id: enrollment.id,
    })
    .setLock('pessimistic_write')
    .getOne();

  const passedResult = await manager
    .getRepository(CourseFinalResult)
    .findOne({
      where: {
        enrollment: {
          id: enrollment.id,
        },
        status: CourseFinalResultStatus.PASSED,
      },
    });

  if (passedResult) {
  throw new ConflictException(
    `Student ${enrollment.student.studentId} has already passed this course`,
  );
}

const pendingFinalResult = await resultRepository
  .createQueryBuilder('result')
  .innerJoin('result.assessment', 'exam')
  .innerJoin('result.enrollment', 'examEnrollment')
  .where('examEnrollment.id = :enrollmentId', {
    enrollmentId: enrollment.id,
  })
  .andWhere('exam.type = :type', {
    type: AcademicAssessmentType.FINAL,
  })
  .andWhere('exam.id != :assessmentId', {
    assessmentId: assessment.id,
  })
  .andWhere('exam.status != :closedStatus', {
    closedStatus: AcademicAssessmentStatus.CLOSED,
  })
  .getOne();

if (pendingFinalResult) {
  throw new ConflictException(
    `Student ${enrollment.student.studentId} already has a pending final examination result`,
  );
}
}

          let marksObtained: number | null =
            null;

          if (
            item.status ===
            AcademicResultStatus.GRADED
          ) {
            if (
              item.marksObtained === undefined ||
              item.marksObtained === null
            ) {
              throw new BadRequestException(
                `Marks are required for student ${enrollment.student.studentId}`,
              );
            }

            marksObtained = Number(
              item.marksObtained,
            );

            if (
              !Number.isFinite(
                marksObtained,
              ) ||
              marksObtained < 0 ||
              marksObtained >
                Number(assessment.maxMarks)
            ) {
              throw new BadRequestException(
                `Marks must be between 0 and ${assessment.maxMarks} for student ${enrollment.student.studentId}`,
              );
            }
          } else if (
            item.marksObtained !== undefined &&
            item.marksObtained !== null
          ) {
            throw new BadRequestException(
              'Absent or excused results cannot have numeric marks',
            );
          }

          if (existing) {
            existing.status =
              item.status;

            existing.marksObtained =
              marksObtained;

            existing.feedback =
              item.feedback?.trim() || null;

            existing.gradedById =
              actorId;

            existing.gradedAt =
              new Date();

            await resultRepository.save(
              existing,
            );
          } else {
            const result =
              resultRepository.create({
                assessment,

                enrollment,

                status:
                  item.status,

                marksObtained,

                feedback:
                  item.feedback?.trim() ||
                  null,

                gradedById:
                  actorId,

                gradedAt:
                  new Date(),
              });

            await resultRepository.save(
              result,
            );
          }
        }
      },
    );

    return {
      message:
        'Academic results saved successfully',

      assessmentId,

      processed: dto.results.length,

      roster:
        await this.getAssessmentRoster(
          assessmentId,
        ),
    };
  }

  async getFinalResultHistory(
    enrollmentId: string,
  ) {
    const enrollment =
      await this.enrollments.findOne({
        where: {
          id: enrollmentId,
        },
        relations: {
          student: true,
          course: true,
          batch: true,
        },
      });

    if (!enrollment) {
      throw new NotFoundException(
        'Course enrollment not found',
      );
    }

    const results = await this.dataSource
      .getRepository(CourseFinalResult)
      .find({
        where: {
          enrollment: {
            id: enrollmentId,
          },
        },
        relations: {
          assessmentResult: {
            assessment: true,
          },
        },
        order: {
          attemptNumber: 'DESC',
        },
      });

    const history = results.map((result) => ({
      id: result.id,

      attemptNumber: result.attemptNumber,

      assessmentId:
        result.assessmentResult.assessment.id,

      assessmentTitle:
        result.assessmentResult.assessment.title,

      maxMarks: result.maxMarks,

      passMarks: result.passMarks,

      marksObtained: result.marksObtained,

      percentage: this.percentage(
        result.marksObtained,
        result.maxMarks,
      ),

      status: result.status,

      examDate: result.examDate,

      feedback: result.feedback,

      finalizedById: result.finalizedById,

      finalizedAt: result.finalizedAt,
    }));

    const currentResult = history[0] ?? null;

    return {
      enrollmentId: enrollment.id,

      enrollmentStatus: enrollment.status,

      completedOn: enrollment.completedOn,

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

      finalResultStatus:
        currentResult?.status ?? 'NOT_EVALUATED',

      totalAttempts: history.length,

      currentResult,

      history,
    };
  }

  // =====================================
  // STUDENT ACADEMIC REPORT
  // =====================================

  async getStudentReport(
    studentId: string,
    query: StudentAcademicReportQueryDto,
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

    const qb = this.results
      .createQueryBuilder('result')
      .innerJoinAndSelect(
        'result.assessment',
        'assessment',
      )
      .innerJoinAndSelect(
        'assessment.batch',
        'batch',
      )
      .innerJoinAndSelect(
        'batch.course',
        'course',
      )
      .innerJoinAndSelect(
        'result.enrollment',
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
        'assessment.status IN (:...visibleStatuses)',
        {
          visibleStatuses: [
            AcademicAssessmentStatus.PUBLISHED,
            AcademicAssessmentStatus.CLOSED,
          ],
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

    const results = await qb
      .orderBy(
        'assessment.assessmentDate',
        'DESC',
        'NULLS LAST',
      )
      .addOrderBy(
        'assessment.createdAt',
        'DESC',
      )
      .getMany();

    const summary = this.emptySummary();

    const history = results.map(
      (result) => {
        this.addResultToSummary(
          summary,
          result,
        );

        return {
          ...this.formatResult(result),

          course: {
            id:
              result.assessment.batch.course.id,

            name:
              result.assessment.batch.course.name,

            code:
              result.assessment.batch.course.code,
          },

          batch: {
            id:
              result.assessment.batch.id,

            batchCode:
              result.assessment.batch.batchCode,
          },

          assessment: {
            id: result.assessment.id,

            title:
              result.assessment.title,

            type:
              result.assessment.type,

            assessmentDate:
              result.assessment.assessmentDate,

            status:
              result.assessment.status,
          },
        };
      },
    );

    return {
      student: {
        id: student.id,

        studentId:
          student.studentId,

        fullName:
          student.fullName,
      },

      summary:
        this.formatSummary(summary),

      history,
    };
  }

  // =====================================
  // BATCH ACADEMIC REPORT
  // =====================================

  async getBatchReport(
    batchId: string,
  ) {
    const batch =
      await this.batchOr404(batchId);

    const assessments =
      await this.assessments.find({
        where: {
          batch: {
            id: batchId,
          },
        },

        order: {
          assessmentDate: 'ASC',
          createdAt: 'ASC',
        },
      });

    const assessmentIds =
      assessments.map(
        (assessment) =>
          assessment.id,
      );

    const results =
      assessmentIds.length > 0
        ? await this.results.find({
            where: {
              assessment: {
                id: In(assessmentIds),
              },
            },

            relations: {
              assessment: true,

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

    type BatchStudentEntry = {
      studentId: string;
      fullName: string;
      enrollmentId: string;
      enrollmentStatus: EnrollmentStatus;
      summary: ResultSummary;
    };

    const studentMap =
      new Map<string, BatchStudentEntry>();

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

          summary:
            this.emptySummary(),
        },
      );
    }

    for (const result of results) {
      const enrollment =
        result.enrollment;

      let entry = studentMap.get(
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

          summary:
            this.emptySummary(),
        };

        studentMap.set(
          enrollment.id,
          entry,
        );
      }

      this.addResultToSummary(
        entry.summary,
        result,
      );
    }

    const students =
      Array.from(
        studentMap.values(),
      )
        .map((entry) => ({
          studentId:
            entry.studentId,

          fullName:
            entry.fullName,

          enrollmentId:
            entry.enrollmentId,

          enrollmentStatus:
            entry.enrollmentStatus,

          ...this.formatSummary(
            entry.summary,
          ),
        }))
        .sort((a, b) =>
          a.fullName.localeCompare(
            b.fullName,
          ),
        );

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

      totalAssessments:
        assessments.length,

      publishedAssessments:
        assessments.filter(
          (assessment) =>
            assessment.status ===
              AcademicAssessmentStatus.PUBLISHED ||
            assessment.status ===
              AcademicAssessmentStatus.CLOSED,
        ).length,

      totalStudents:
        students.length,

      students,
    };
  }
}
