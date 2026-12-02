import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';

import { DataSource } from 'typeorm';

import {
  StudentImportHistory,
  StudentImportStatus,
} from './entities/student-import-history.entity';

import {
  StudentImportIssue,
} from './interfaces/student-import.interface';

import {
  sanitizeStudentImportIssues,
} from './utils/student-import-history.persistence';

// ========================================
// IMPORT HISTORY QUERY
// ========================================

export interface StudentImportHistoryQuery {
  page?: number | string;

  limit?: number | string;

  status?: StudentImportStatus | string;
}

// ========================================
// STUDENT IMPORT HISTORY SERVICE
// ========================================

@Injectable()
export class StudentImportHistoryService {
  constructor(
    private readonly dataSource: DataSource,
  ) {}

  // ========================================
  // GET HISTORY REPOSITORY
  // ========================================

  private get repository() {
    return this.dataSource.getRepository(
      StudentImportHistory,
    );
  }

  // ========================================
  // VALIDATE PAGINATION VALUE
  // ========================================

  private normalizePagination(
    value: number | string | undefined,

    defaultValue: number,

    maximum: number,
  ): number {
    if (value === undefined) {
      return defaultValue;
    }

    if (
      typeof value !== 'number' &&
      typeof value !== 'string'
    ) {
      throw new BadRequestException(
        'Invalid pagination value',
      );
    }

    if (
      typeof value === 'string' &&
      !/^[0-9]+$/.test(value)
    ) {
      throw new BadRequestException(
        'Invalid pagination value',
      );
    }

    const normalized = Number(value);

    if (
      !Number.isSafeInteger(normalized) ||

      normalized < 1 ||

      normalized > maximum
    ) {
      throw new BadRequestException(
        `Pagination value must be between 1 and ${maximum}`,
      );
    }

    return normalized;
  }

  // ========================================
  // VALIDATE IMPORT STATUS
  // ========================================

  private normalizeStatus(
    value?: StudentImportStatus | string,
  ): StudentImportStatus | undefined {
    if (
      value === undefined ||
      value === ''
    ) {
      return undefined;
    }

    if (typeof value !== 'string') {
      throw new BadRequestException(
        'Invalid student import status',
      );
    }

    const status =
      value.trim().toUpperCase();

    if (
      !Object.values(
        StudentImportStatus,
      ).includes(
        status as StudentImportStatus,
      )
    ) {
      throw new BadRequestException(
        'Invalid student import status',
      );
    }

    return status as StudentImportStatus;
  }

  // ========================================
  // VALIDATE IMPORT ID
  // ========================================

  private normalizeImportId(
    importId: string,
  ): string {
    if (
      typeof importId !== 'string' ||

      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        importId,
      )
    ) {
      throw new BadRequestException(
        'Invalid student import ID',
      );
    }

    return importId.toLowerCase();
  }

  // ========================================
  // EXTRACT SAFE IMPORT ERRORS
  // ========================================

  private extractErrors(
    history: StudentImportHistory,
  ): StudentImportIssue[] {
    const rawErrors =
      history.errorSummary?.errors;

    if (!Array.isArray(rawErrors)) {
      return [];
    }

    const validErrors =
      rawErrors.filter(
        (item): item is StudentImportIssue =>
          item !== null &&

          typeof item === 'object' &&

          typeof item.rowNumber === 'number' &&

          typeof item.field === 'string' &&

          typeof item.code === 'string' &&

          typeof item.message === 'string',
      );

    return sanitizeStudentImportIssues(
      validErrors,
    );
  }

  // ========================================
  // FORMAT IMPORT HISTORY RESPONSE
  // ========================================

  private formatHistory(
    history: StudentImportHistory,

    includeErrors = false,
  ) {
    return {
      id:
        history.id,

      importId:
        history.importId,

      fileName:
        history.fileName,

      status:
        history.status,

      totalRows:
        history.totalRows,

      successfulRows:
        history.successfulRows,

      duplicateRows:
        history.duplicateRows,

      failedRows:
        history.failedRows,

      createdStudents:
        history.createdStudents,

      createdAdmissions:
        history.createdAdmissions,

      createdEducationRecords:
        history.createdEducationRecords,

      createdEnrollments:
        history.createdEnrollments,

      importedBy:
        history.importedBy

          ? {
              id: history.importedBy.id,
            }

          : null,

      createdAt:
        history.createdAt,

      updatedAt:
        history.updatedAt,

      completedAt:
        history.completedAt,

      ...(includeErrors
        ? {
            fileHash:
              history.fileHash,

            errors:
              this.extractErrors(history),
          }
        : {}),
    };
  }

  // ========================================
  // LIST IMPORT HISTORIES
  // ========================================

  async listHistories(
    query: StudentImportHistoryQuery = {},
  ) {
    const page =
      this.normalizePagination(
        query.page,

        1,

        10000,
      );

    const limit =
      this.normalizePagination(
        query.limit,

        20,

        100,
      );

    const status =
      this.normalizeStatus(
        query.status,
      );

    // ======================================
    // BUILD PAGINATED DATABASE QUERY
    // ======================================

    const queryBuilder =
      this.repository
        .createQueryBuilder('history')

        .leftJoin(
          'history.importedBy',

          'actor',
        )

        .select([
          'history.id',
          'history.importId',
          'history.fileName',
          'history.status',
          'history.totalRows',
          'history.successfulRows',
          'history.duplicateRows',
          'history.failedRows',
          'history.createdStudents',
          'history.createdAdmissions',
          'history.createdEducationRecords',
          'history.createdEnrollments',
          'history.createdAt',
          'history.updatedAt',
          'history.completedAt',
          'actor.id',
        ])

        .orderBy(
          'history.createdAt',

          'DESC',
        )

        .addOrderBy(
          'history.id',

          'DESC',
        );

    // ======================================
    // OPTIONAL STATUS FILTER
    // ======================================

    if (status) {
      queryBuilder.andWhere(
        'history.status = :status',

        { status },
      );
    }

    // ======================================
    // EXECUTE PAGINATED QUERY
    // ======================================

    const [histories, total] =
      await queryBuilder

        .skip(
          (page - 1) * limit,
        )

        .take(limit)

        .getManyAndCount();

    // ======================================
    // RETURN PAGINATED RESPONSE
    // ======================================

    return {
      data:
        histories.map(
          (history) =>
            this.formatHistory(history),
        ),

      meta: {
        total,

        page,

        limit,

        totalPages:
          Math.ceil(total / limit),

        hasNextPage:
          page * limit < total,

        hasPreviousPage:
          page > 1,
      },
    };
  }

  // ========================================
  // FIND IMPORT HISTORY ENTITY
  // ========================================

  private async findHistoryEntity(
    importId: string,
  ): Promise<StudentImportHistory> {
    const normalizedImportId =
      this.normalizeImportId(
        importId,
      );

    const history =
      await this.repository

        .createQueryBuilder('history')

        .leftJoin(
          'history.importedBy',

          'actor',
        )

        .select('history')

        .addSelect('actor.id')

        .where(
          'history.importId = :importId',

          {
            importId:
              normalizedImportId,
          },
        )

        .getOne();

    if (!history) {
      throw new NotFoundException(
        'Student import history was not found',
      );
    }

    return history;
  }

  // ========================================
  // GET INDIVIDUAL IMPORT DETAILS
  // ========================================

  async getHistory(
    importId: string,
  ) {
    const history =
      await this.findHistoryEntity(
        importId,
      );

    return this.formatHistory(
      history,

      true,
    );
  }

  // ========================================
  // ESCAPE CSV VALUE
  // ========================================

  private escapeCsvValue(
    value: string | number,
  ): string {
    let text = String(value);

    // Prevent spreadsheet formula injection.

    if (
      /^[\s\u0000-\u001f]*[=+\-@]/.test(
        text,
      ) ||

      /^[\t\r\n]/.test(text)
    ) {
      text = `'${text}`;
    }

    return `"${text.replace(/"/g, '""')}"`;
  }

  // ========================================
  // GENERATE IMPORT ERROR REPORT
  // ========================================

  async generateErrorReport(
    importId: string,
  ): Promise<{
    fileName: string;

    contentType: string;

    buffer: Buffer;
  }> {
    const history =
      await this.findHistoryEntity(
        importId,
      );

    if (
      history.status ===
      StudentImportStatus.PROCESSING
    ) {
      throw new BadRequestException(
        'Import is still processing',
      );
    }

    const errors =
      this.extractErrors(
        history,
      );

    // ======================================
    // CSV HEADER
    // ======================================

    const lines: string[] = [
      [
        'Row Number',

        'Field',

        'Error Code',

        'Error Message',
      ]

        .map(
          (value) =>
            this.escapeCsvValue(value),
        )

        .join(','),
    ];

    // ======================================
    // CSV ERROR ROWS
    // ======================================

    for (const error of errors) {
      lines.push(
        [
          error.rowNumber,

          error.field,

          error.code,

          error.message,
        ]

          .map(
            (value) =>
              this.escapeCsvValue(value),
          )

          .join(','),
      );
    }

    // ======================================
    // UTF-8 BOM FOR EXCEL COMPATIBILITY
    // ======================================

    const csvContent =
      '\uFEFF' +
      lines.join('\r\n') +
      '\r\n';

    const buffer =
      Buffer.from(
        csvContent,

        'utf8',
      );

    // ======================================
    // RETURN DOWNLOADABLE REPORT
    // ======================================

    return {
      fileName:
        `student-import-errors-${history.importId}.csv`,

      contentType:
        'text/csv; charset=utf-8',

      buffer,
    };
  }
}