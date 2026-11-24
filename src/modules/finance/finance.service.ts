
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';

import {
  DataSource,
  In,
  QueryFailedError,
  Repository,
} from 'typeorm';

import {
  CourseBatch,
} from '../course/entities/course-batch.entity';

import {
  CourseEnrollment,
  EnrollmentStatus,
} from '../course/entities/course-enrollment.entity';

import {
  Student,
} from '../student/entities/student.entity';

import {
  StudentFeeAccount,
} from './entities/student-fee-account.entity';

import {
  FeeTransactionStatus,
  FeeTransactionType,
  StudentFeeTransaction,
} from './entities/student-fee-transaction.entity';

import {
  CreateStudentFeeAccountDto,
  RecordFeePaymentDto,
  RecordFeeRefundDto,
  StudentFeeAccountQueryDto,
  UpdateStudentFeeAccountDto,
  VoidFeeTransactionDto,
} from './dto/finance.dto';

// =====================================
// MONEY HELPERS
// =====================================

const MAX_CENTS = 999999999999n;

type FeeSummary = {
  courseFee: string;
  discountAmount: string;
  netPayable: string;
  totalPaid: string;
  totalRefunded: string;
  netPaid: string;
  outstandingDue: string;
  creditBalance: string;
  paymentStatus:
    | 'UNPAID'
    | 'PARTIAL'
    | 'PAID'
    | 'CREDIT';
};

function moneyToCents(
  value: string,
  label: string,
): bigint {
  if (
    typeof value !== 'string' ||
    !/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(value)
  ) {
    throw new BadRequestException(
      `${label} must be a valid money string`,
    );
  }

  const [whole, fraction = ''] = value.split('.');

  const cents =
    BigInt(whole) * 100n +
    BigInt(fraction.padEnd(2, '0') || '0');

  if (cents > MAX_CENTS) {
    throw new BadRequestException(
      `${label} exceeds the maximum supported amount`,
    );
  }

  return cents;
}

function centsToMoney(cents: bigint): string {
  const negative = cents < 0n;

  const value = negative ? -cents : cents;

  const whole = value / 100n;

  const fraction = (value % 100n)
    .toString()
    .padStart(2, '0');

  return `${negative ? '-' : ''}${whole}.${fraction}`;
}

function validateDate(
  value: string | null | undefined,
): void {
  if (!value) return;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BadRequestException(
      'Date must use YYYY-MM-DD format',
    );
  }

  const [year, month, day] =
    value.split('-').map(Number);

  const date = new Date(
    Date.UTC(year, month - 1, day),
  );

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    throw new BadRequestException('Invalid date');
  }
}

// =====================================
// FINANCE SERVICE
// =====================================

@Injectable()
export class FinanceService {
  constructor(
    @InjectRepository(StudentFeeAccount)
    private readonly accounts:
      Repository<StudentFeeAccount>,

    @InjectRepository(StudentFeeTransaction)
    private readonly transactions:
      Repository<StudentFeeTransaction>,

    @InjectRepository(CourseEnrollment)
    private readonly enrollments:
      Repository<CourseEnrollment>,

    @InjectRepository(CourseBatch)
    private readonly batches:
      Repository<CourseBatch>,

    @InjectRepository(Student)
    private readonly students:
      Repository<Student>,

    private readonly dataSource: DataSource,
  ) {}

  // =====================================
  // VALIDATE FEE CONFIGURATION
  // =====================================

  private validateFee(
    courseFee: string,
    discountAmount: string,
  ) {
    const fee = moneyToCents(
      courseFee,
      'Course fee',
    );

    const discount = moneyToCents(
      discountAmount,
      'Discount',
    );

    if (discount > fee) {
      throw new BadRequestException(
        'Discount cannot exceed the course fee',
      );
    }

    return {
      courseFee: centsToMoney(fee),
      discountAmount: centsToMoney(discount),
    };
  }

  // =====================================
  // CALCULATE FEE SUMMARY
  // =====================================

  private calculateSummary(
    account: StudentFeeAccount,
    transactions: StudentFeeTransaction[],
  ): FeeSummary {
    const courseFee = moneyToCents(
      account.courseFee,
      'Course fee',
    );

    const discount = moneyToCents(
      account.discountAmount,
      'Discount',
    );

    const netPayable = courseFee - discount;

    let totalPaid = 0n;
    let totalRefunded = 0n;

    for (const transaction of transactions) {
      if (
        transaction.status !==
        FeeTransactionStatus.POSTED
      ) {
        continue;
      }

      const amount = moneyToCents(
        transaction.amount,
        'Transaction amount',
      );

      if (
        transaction.type ===
        FeeTransactionType.PAYMENT
      ) {
        totalPaid += amount;
      }

      if (
        transaction.type ===
        FeeTransactionType.REFUND
      ) {
        totalRefunded += amount;
      }
    }

    const netPaid = totalPaid - totalRefunded;

    const balance = netPayable - netPaid;

    const outstandingDue =
      balance > 0n ? balance : 0n;

    const creditBalance =
      balance < 0n ? -balance : 0n;

    let paymentStatus: FeeSummary['paymentStatus'];

    if (creditBalance > 0n) {
      paymentStatus = 'CREDIT';
    } else if (outstandingDue === 0n) {
      paymentStatus = 'PAID';
    } else if (netPaid > 0n) {
      paymentStatus = 'PARTIAL';
    } else {
      paymentStatus = 'UNPAID';
    }

    return {
      courseFee: centsToMoney(courseFee),
      discountAmount: centsToMoney(discount),
      netPayable: centsToMoney(netPayable),
      totalPaid: centsToMoney(totalPaid),
      totalRefunded: centsToMoney(totalRefunded),
      netPaid: centsToMoney(netPaid),
      outstandingDue: centsToMoney(outstandingDue),
      creditBalance: centsToMoney(creditBalance),
      paymentStatus,
    };
  }

  // =====================================
  // COMBINE MULTIPLE FEE ACCOUNTS
  // =====================================

  private combinedSummary(
    summaries: FeeSummary[],
  ) {
    const totals = {
      courseFee: 0n,
      discountAmount: 0n,
      netPayable: 0n,
      totalPaid: 0n,
      totalRefunded: 0n,
      netPaid: 0n,
      outstandingDue: 0n,
      creditBalance: 0n,
    };

    for (const summary of summaries) {
      totals.courseFee += moneyToCents(
        summary.courseFee,
        'Course fee',
      );

      totals.discountAmount += moneyToCents(
        summary.discountAmount,
        'Discount',
      );

      totals.netPayable += moneyToCents(
        summary.netPayable,
        'Net payable',
      );

      totals.totalPaid += moneyToCents(
        summary.totalPaid,
        'Total paid',
      );

      totals.totalRefunded += moneyToCents(
        summary.totalRefunded,
        'Total refunded',
      );

      totals.netPaid += moneyToCents(
        summary.netPaid,
        'Net paid',
      );

      totals.outstandingDue += moneyToCents(
        summary.outstandingDue,
        'Outstanding due',
      );

      totals.creditBalance += moneyToCents(
        summary.creditBalance,
        'Credit balance',
      );
    }

    return {
      courseFee: centsToMoney(totals.courseFee),
      discountAmount: centsToMoney(
        totals.discountAmount,
      ),
      netPayable: centsToMoney(totals.netPayable),
      totalPaid: centsToMoney(totals.totalPaid),
      totalRefunded: centsToMoney(
        totals.totalRefunded,
      ),
      netPaid: centsToMoney(totals.netPaid),
      outstandingDue: centsToMoney(
        totals.outstandingDue,
      ),
      creditBalance: centsToMoney(
        totals.creditBalance,
      ),
    };
  }

  // =====================================
  // TRANSACTION GROUPING
  // =====================================

  private async transactionMap(
    accountIds: string[],
  ): Promise<Map<string, StudentFeeTransaction[]>> {
    const map = new Map<
      string,
      StudentFeeTransaction[]
    >();

    if (accountIds.length === 0) {
      return map;
    }

    const transactions =
      await this.transactions.find({
        where: {
          account: {
            id: In(accountIds),
          },
        },

        relations: {
          account: true,
        },

        order: {
          transactionDate: 'DESC',
          createdAt: 'DESC',
        },
      });

    for (const transaction of transactions) {
      const accountId = transaction.account.id;

      const current = map.get(accountId) || [];

      current.push(transaction);

      map.set(accountId, current);
    }

    return map;
  }

  // =====================================
  // FORMAT ACCOUNT RESPONSE
  // =====================================

  private formatAccount(
    account: StudentFeeAccount,
    transactions: StudentFeeTransaction[],
  ) {
    return {
      id: account.id,

      enrollment: {
        id: account.enrollment.id,

        status: account.enrollment.status,

        student: {
          id: account.enrollment.student.id,
          studentId:
            account.enrollment.student.studentId,
          fullName:
            account.enrollment.student.fullName,
        },

        course: {
          id: account.enrollment.course.id,
          code: account.enrollment.course.code,
          name: account.enrollment.course.name,
        },

        batch: {
          id: account.enrollment.batch.id,
          batchCode:
            account.enrollment.batch.batchCode,
          title: account.enrollment.batch.title,
        },
      },

      courseFee: account.courseFee,
      discountAmount: account.discountAmount,
      dueDate: account.dueDate,
      remarks: account.remarks,
      createdById: account.createdById,
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,

      summary: this.calculateSummary(
        account,
        transactions,
      ),

      transactions: transactions.map(
        (transaction) => ({
          id: transaction.id,
          type: transaction.type,
          amount: transaction.amount,
          method: transaction.method,
          transactionDate:
            transaction.transactionDate,
          referenceNumber:
            transaction.referenceNumber,
          remarks: transaction.remarks,
          status: transaction.status,
          recordedById:
            transaction.recordedById,
          voidedById:
            transaction.voidedById,
          voidedAt: transaction.voidedAt,
          voidReason: transaction.voidReason,
          createdAt: transaction.createdAt,
        }),
      ),
    };
  }

  // =====================================
  // CREATE STUDENT FEE ACCOUNT
  // =====================================

  async createAccount(
    dto: CreateStudentFeeAccountDto,
    actorId: string,
  ) {
    const enrollment =
      await this.enrollments.findOne({
        where: {
          id: dto.enrollmentId,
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

    if (
      enrollment.status ===
        EnrollmentStatus.CANCELLED ||
      enrollment.status ===
        EnrollmentStatus.WITHDRAWN ||
      enrollment.status ===
        EnrollmentStatus.TRANSFERRED
    ) {
      throw new BadRequestException(
        'Cannot create a new fee account for an inactive or transferred enrollment',
      );
    }

    const existing = await this.accounts.findOne({
      where: {
        enrollment: {
          id: dto.enrollmentId,
        },
      },
    });

    if (existing) {
      throw new ConflictException(
        'A fee account already exists for this enrollment',
      );
    }

    const amounts = this.validateFee(
      dto.courseFee,
      dto.discountAmount ?? '0.00',
    );

    validateDate(dto.dueDate);

    const account = this.accounts.create({
      enrollment,

      courseFee: amounts.courseFee,
      discountAmount: amounts.discountAmount,

      dueDate: dto.dueDate ?? null,
      remarks: dto.remarks?.trim() || null,

      createdById: actorId,
    });

    try {
      const saved = await this.accounts.save(
        account,
      );

      return this.getAccount(saved.id);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (
          error.driverError as {
            code?: string;
          }
        )?.code === '23505'
      ) {
        throw new ConflictException(
          'A fee account already exists for this enrollment',
        );
      }

      throw error;
    }
  }

  // =====================================
  // LIST FEE ACCOUNTS
  // =====================================

  async listAccounts(
    query: StudentFeeAccountQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.accounts
      .createQueryBuilder('account')
      .innerJoinAndSelect(
        'account.enrollment',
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

    const [accounts, total] = await qb
      .orderBy('account.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    const map = await this.transactionMap(
      accounts.map((account) => account.id),
    );

    return {
      data: accounts.map((account) =>
        this.formatAccount(
          account,
          map.get(account.id) || [],
        ),
      ),

      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // =====================================
  // SINGLE FEE ACCOUNT + HISTORY
  // =====================================

  async getAccount(id: string) {
    const account = await this.accounts.findOne({
      where: { id },

      relations: {
        enrollment: {
          student: true,
          course: true,
          batch: true,
        },
      },
    });

    if (!account) {
      throw new NotFoundException(
        'Student fee account not found',
      );
    }

    const transactions =
      await this.transactions.find({
        where: {
          account: { id },
        },

        order: {
          transactionDate: 'DESC',
          createdAt: 'DESC',
        },
      });

    return this.formatAccount(
      account,
      transactions,
    );
  }

  // =====================================
  // UPDATE FEE ACCOUNT
  // =====================================

  async updateAccount(
    id: string,
    dto: UpdateStudentFeeAccountDto,
  ) {
    await this.dataSource.transaction(
      async (manager) => {
        const repository =
          manager.getRepository(
            StudentFeeAccount,
          );

        const account = await repository
          .createQueryBuilder('account')
          .where('account.id = :id', { id })
          .setLock('pessimistic_write')
          .getOne();

        if (!account) {
          throw new NotFoundException(
            'Student fee account not found',
          );
        }

        const amounts = this.validateFee(
          dto.courseFee ?? account.courseFee,
          dto.discountAmount ??
            account.discountAmount,
        );

        account.courseFee = amounts.courseFee;
        account.discountAmount =
          amounts.discountAmount;

        if (dto.dueDate !== undefined) {
          validateDate(dto.dueDate);

          account.dueDate =
            dto.dueDate ?? null;
        }

        if (dto.remarks !== undefined) {
          account.remarks =
            dto.remarks?.trim() || null;
        }

        await repository.save(account);
      },
    );

    return this.getAccount(id);
  }

  // =====================================
  // RECORD PAYMENT / REFUND
  // =====================================

  private async recordTransaction(
    accountId: string,
    dto: RecordFeePaymentDto | RecordFeeRefundDto,
    type: FeeTransactionType,
    actorId: string,
  ) {
    const amount = moneyToCents(
      dto.amount,
      'Transaction amount',
    );

    if (amount <= 0n) {
      throw new BadRequestException(
        'Transaction amount must be greater than zero',
      );
    }

    validateDate(dto.transactionDate);

    await this.dataSource.transaction(
      async (manager) => {
        // Lock the fee account so two concurrent
        // transactions cannot bypass validations.

        const accountRepository =
          manager.getRepository(StudentFeeAccount);

        const transactionRepository =
          manager.getRepository(
            StudentFeeTransaction,
          );

        const account = await accountRepository
          .createQueryBuilder('account')
          .where(
            'account.id = :accountId',
            { accountId },
          )
          .setLock('pessimistic_write')
          .getOne();

        if (!account) {
          throw new NotFoundException(
            'Student fee account not found',
          );
        }

        const previous =
          await transactionRepository.find({
            where: {
              account: {
                id: accountId,
              },
            },
          });

        const summary = this.calculateSummary(
          account,
          previous,
        );

        // Cannot refund more money than
        // the student's current net payment.

        if (
          type === FeeTransactionType.REFUND
        ) {
          const netPaid = moneyToCents(
            summary.netPaid,
            'Net paid',
          );

          if (amount > netPaid) {
            throw new BadRequestException(
              `Refund exceeds the available net paid amount (${summary.netPaid})`,
            );
          }
        }

        const referenceNumber =
          dto.referenceNumber?.trim() || null;

        // Block accidental duplicate entries
        // when an external reference is supplied.

        if (referenceNumber) {
          const duplicate = previous.some(
            (transaction) =>
              transaction.status ===
                FeeTransactionStatus.POSTED &&
              transaction.type === type &&
              transaction.method === dto.method &&
              transaction.referenceNumber ===
                referenceNumber,
          );

          if (duplicate) {
            throw new ConflictException(
              'A posted transaction already uses this reference for the same method and type',
            );
          }
        }

        const transaction =
          transactionRepository.create({
            account,

            type,
            amount: centsToMoney(amount),

            method: dto.method,
            transactionDate:
              dto.transactionDate,

            referenceNumber,

            remarks:
              dto.remarks?.trim() || null,

            status:
              FeeTransactionStatus.POSTED,

            recordedById: actorId,
          });

        await transactionRepository.save(
          transaction,
        );
      },
    );

    return this.getAccount(accountId);
  }

  // =====================================
  // ADD STUDENT PAYMENT
  // =====================================

  async recordPayment(
    accountId: string,
    dto: RecordFeePaymentDto,
    actorId: string,
  ) {
    return this.recordTransaction(
      accountId,
      dto,
      FeeTransactionType.PAYMENT,
      actorId,
    );
  }

  // =====================================
  // ADD STUDENT REFUND
  // =====================================

  async recordRefund(
    accountId: string,
    dto: RecordFeeRefundDto,
    actorId: string,
  ) {
    return this.recordTransaction(
      accountId,
      dto,
      FeeTransactionType.REFUND,
      actorId,
    );
  }

  // =====================================
  // VOID TRANSACTION
  // =====================================

  async voidTransaction(
    transactionId: string,
    dto: VoidFeeTransactionDto,
    actorId: string,
  ) {
    const reason = dto.reason.trim();

    if (reason.length < 5) {
      throw new BadRequestException(
        'A valid void reason is required',
      );
    }

    const lookup = await this.transactions.findOne({
      where: {
        id: transactionId,
      },

      relations: {
        account: true,
      },
    });

    if (!lookup) {
      throw new NotFoundException(
        'Fee transaction not found',
      );
    }

    const accountId = lookup.account.id;

    await this.dataSource.transaction(
      async (manager) => {
        const accountRepository =
          manager.getRepository(
            StudentFeeAccount,
          );

        const transactionRepository =
          manager.getRepository(
            StudentFeeTransaction,
          );

        // Keep lock order consistent with
        // payment and refund operations.

        const account = await accountRepository
          .createQueryBuilder('account')
          .where(
            'account.id = :accountId',
            { accountId },
          )
          .setLock('pessimistic_write')
          .getOne();

        if (!account) {
          throw new NotFoundException(
            'Student fee account not found',
          );
        }

        const transaction =
          await transactionRepository
            .createQueryBuilder('transaction')
            .where(
              'transaction.id = :transactionId',
              { transactionId },
            )
            .setLock('pessimistic_write')
            .getOne();

        if (!transaction) {
          throw new NotFoundException(
            'Fee transaction not found',
          );
        }

        if (
          transaction.status ===
          FeeTransactionStatus.VOIDED
        ) {
          throw new ConflictException(
            'Transaction is already voided',
          );
        }

        const allTransactions =
          await transactionRepository.find({
            where: {
              account: {
                id: accountId,
              },
            },
          });

        // Simulate the void operation first.
        // A payment must not be voided if that
        // would leave refunds above payments.

        const simulated = allTransactions.map(
          (item) => {
            if (item.id !== transactionId) {
              return item;
            }

            return {
              ...item,
              status:
                FeeTransactionStatus.VOIDED,
            } as StudentFeeTransaction;
          },
        );

        const nextSummary =
          this.calculateSummary(
            account,
            simulated,
          );

        if (
          nextSummary.netPaid.startsWith('-')
        ) {
          throw new BadRequestException(
            'Cannot void this payment because existing refunds would exceed remaining payments',
          );
        }

        transaction.status =
          FeeTransactionStatus.VOIDED;

        transaction.voidedById = actorId;
        transaction.voidedAt = new Date();
        transaction.voidReason = reason;

        await transactionRepository.save(
          transaction,
        );
      },
    );

    return this.getAccount(accountId);
  }

  // =====================================
  // STUDENT FINANCE REPORT
  // =====================================

  async getStudentReport(
    studentId: string,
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

    const enrollments =
      await this.enrollments.find({
        where: {
          student: {
            id: studentId,
          },
        },

        relations: {
          student: true,
          course: true,
          batch: true,
        },

        order: {
          createdAt: 'DESC',
        },
      });

    const enrollmentIds = enrollments.map(
      (enrollment) => enrollment.id,
    );

    const accounts = enrollmentIds.length
      ? await this.accounts.find({
          where: {
            enrollment: {
              id: In(enrollmentIds),
            },
          },

          relations: {
            enrollment: {
              student: true,
              course: true,
              batch: true,
            },
          },
        })
      : [];

    const accountMap = new Map(
      accounts.map((account) => [
        account.enrollment.id,
        account,
      ]),
    );

    const transactionGroups =
      await this.transactionMap(
        accounts.map((account) => account.id),
      );

    const summaries: FeeSummary[] = [];

    const items = enrollments.map(
      (enrollment) => {
        const account = accountMap.get(
          enrollment.id,
        );

        const transactions = account
          ? transactionGroups.get(account.id) || []
          : [];

        if (account) {
          summaries.push(
            this.calculateSummary(
              account,
              transactions,
            ),
          );
        }

        return {
          enrollmentId: enrollment.id,
          enrollmentStatus:
            enrollment.status,

          course: {
            id: enrollment.course.id,
            name: enrollment.course.name,
            code: enrollment.course.code,
          },

          batch: {
            id: enrollment.batch.id,
            batchCode:
              enrollment.batch.batchCode,
          },

          feeAccount: account
            ? this.formatAccount(
                account,
                transactions,
              )
            : null,
        };
      },
    );

    return {
      student: {
        id: student.id,
        studentId: student.studentId,
        fullName: student.fullName,
      },

      totalEnrollments:
        enrollments.length,

      configuredAccounts:
        accounts.length,

      summary:
        this.combinedSummary(summaries),

      enrollments: items,
    };
  }

  // =====================================
  // BATCH FINANCE REPORT
  // =====================================

  async getBatchReport(
    batchId: string,
  ) {
    const batch = await this.batches.findOne({
      where: {
        id: batchId,
      },

      relations: {
        course: true,
      },
    });

    if (!batch) {
      throw new NotFoundException(
        'Batch not found',
      );
    }

    const enrollments =
      await this.enrollments.find({
        where: {
          batch: {
            id: batchId,
          },
        },

        relations: {
          student: true,
          course: true,
          batch: true,
        },
      });

    const enrollmentIds = enrollments.map(
      (enrollment) => enrollment.id,
    );

    const accounts = enrollmentIds.length
      ? await this.accounts.find({
          where: {
            enrollment: {
              id: In(enrollmentIds),
            },
          },

          relations: {
            enrollment: {
              student: true,
              course: true,
              batch: true,
            },
          },
        })
      : [];

    const accountMap = new Map(
      accounts.map((account) => [
        account.enrollment.id,
        account,
      ]),
    );

    const transactionGroups =
      await this.transactionMap(
        accounts.map((account) => account.id),
      );

    const summaries: FeeSummary[] = [];

    const students = enrollments.map(
      (enrollment) => {
        const account = accountMap.get(
          enrollment.id,
        );

        const summary = account
          ? this.calculateSummary(
              account,
              transactionGroups.get(account.id) ||
                [],
            )
          : null;

        if (summary) {
          summaries.push(summary);
        }

        return {
          student: {
            id: enrollment.student.id,
            studentId:
              enrollment.student.studentId,
            fullName:
              enrollment.student.fullName,
          },

          enrollmentId:
            enrollment.id,

          enrollmentStatus:
            enrollment.status,

          feeAccountId:
            account?.id ?? null,

          summary,
        };
      },
    );

    return {
      batch: {
        id: batch.id,
        batchCode: batch.batchCode,
        title: batch.title,

        course: {
          id: batch.course.id,
          name: batch.course.name,
          code: batch.course.code,
        },
      },

      totalStudents: enrollments.length,
      configuredAccounts: accounts.length,

      summary:
        this.combinedSummary(summaries),

      students,
    };
  }
}
