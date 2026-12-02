import {
  Injectable,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';

import {
  ConfigService,
} from '@nestjs/config';

import {
  DataSource,
} from 'typeorm';

import {
  StudentImportPreview,
  ValidatedStudentImportRow,
  StudentImportPreviewSummary,
  StudentImportResult,
} from './interfaces/student-import.interface';

import {
  STUDENT_IMPORT_CONFIG,
} from './utils/student-import.constants';

import {
  runStudentImportWorker,
} from './utils/student-import-worker.util';

import {
  validateStudentImportRows,
  buildStudentImportPreviewSummary,
} from './utils/student-import-row.validator';

import {
  validateStudentImportDuplicates,
} from './utils/student-import-duplicate.validator';

import {
  validateStudentImportCourses,
  ResolvedImportEnrollment,
} from './utils/student-import-course.validator';

import {
  generateStudentImportValidationHash,
  generateStudentImportFileHash,
} from './utils/student-import-hash.util';

import {
  generateStudentImportToken,
  verifyStudentImportToken,
} from './utils/student-import-token.util';

import {
  executeStudentImportTransaction,
} from './utils/student-import-transaction.util';

// ========================================
// INTERNAL IMPORT VALIDATION RESULT
// ========================================

interface InternalStudentImportValidationResult {
  fileName: string;

  fileHash: string;

  rows: ValidatedStudentImportRow[];

  summary: StudentImportPreviewSummary;

  resolvedEnrollments: Map<
    number,
    ResolvedImportEnrollment[]
  >;

  validationHash: string;
}

// ========================================
// STUDENT IMPORT SERVICE
// ========================================

@Injectable()
export class StudentImportService {
  constructor(
    private readonly dataSource: DataSource,

    private readonly configService: ConfigService,
  ) {}

  // ========================================
  // GET IMPORT SIGNING SECRET
  // ========================================

  private getSigningSecret(): string {
    const secret =
      this.configService.get<string>(
        'STUDENT_IMPORT_SIGNING_SECRET',
      );

    if (
      !secret ||
      Buffer.byteLength(secret, 'utf8') < 32
    ) {
      throw new InternalServerErrorException(
        'Student import security configuration is unavailable',
      );
    }

    return secret;
  }

  // ========================================
  // VALIDATE IMPORT ACTOR
  // ========================================

  private validateActorId(
    actorId: string,
  ): void {
    if (
      typeof actorId !== 'string' ||

      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        actorId,
      )
    ) {
      throw new BadRequestException(
        'Invalid student import user',
      );
    }
  }

  // ========================================
  // VALIDATE UPLOADED FILE INPUT
  // ========================================

  private validateImportFileInput(
    buffer: Buffer,

    fileName: string,
  ): void {
    // ======================================
    // VERIFY FILE BUFFER
    // ======================================

    if (
      !Buffer.isBuffer(buffer) ||

      buffer.length === 0
    ) {
      throw new BadRequestException(
        'A valid Excel file is required',
      );
    }

    // ======================================
    // VERIFY FILE SIZE
    // ======================================

    if (
      buffer.length >
      STUDENT_IMPORT_CONFIG.MAX_FILE_SIZE
    ) {
      throw new BadRequestException(
        'Excel file exceeds the maximum allowed size',
      );
    }

    // ======================================
    // VERIFY FILE NAME AND EXTENSION
    // ======================================

    if (
      typeof fileName !== 'string' ||

      !fileName.trim() ||

      fileName.length > 255 ||

      /[\/\\\u0000-\u001f\u007f]/.test(
        fileName,
      ) ||

      !fileName
        .toLowerCase()
        .endsWith(
          STUDENT_IMPORT_CONFIG.ALLOWED_EXTENSION,
        )
    ) {
      throw new BadRequestException(
        'Invalid student import Excel file name',
      );
    }

    // ======================================
    // VERIFY XLSX ZIP SIGNATURE
    // ======================================

    if (
      buffer.length < 4 ||

      buffer[0] !== 0x50 ||

      buffer[1] !== 0x4b ||

      buffer[2] !== 0x03 ||

      buffer[3] !== 0x04
    ) {
      throw new BadRequestException(
        'Invalid Excel file format',
      );
    }
  }

  // ========================================
  // COMPLETE IMPORT VALIDATION PIPELINE
  // ========================================

  private async validateImportFile(
    buffer: Buffer,

    fileName: string,
  ): Promise<InternalStudentImportValidationResult> {
    // ========================================
    // STEP 1: SECURE EXCEL WORKER PROCESSING
    // ========================================

    const workbook =
      await runStudentImportWorker(
        buffer,
        fileName,
      );

    // ========================================
    // STEP 2: VALIDATE ALL STUDENT DATA
    // ========================================

    const validatedRows =
      validateStudentImportRows(
        workbook,
      );

    // ========================================
    // STEP 3: DATABASE DUPLICATE VALIDATION
    // ========================================

    const duplicateResult =
      await validateStudentImportDuplicates(
        this.dataSource.manager,

        validatedRows,
      );

    // ========================================
    // STEP 4: COURSE AND BATCH VALIDATION
    // ========================================

    const courseResult =
      await validateStudentImportCourses(
        this.dataSource.manager,

        duplicateResult.rows,
      );

    // ========================================
    // STEP 5: BUILD FINAL PREVIEW SUMMARY
    // ========================================

    const summary =
      buildStudentImportPreviewSummary(
        courseResult.rows,
      );

    // ========================================
    // STEP 6: GENERATE VALIDATION HASH
    // ========================================

    const validationHash =
      generateStudentImportValidationHash(
        courseResult.rows,

        summary,

        courseResult.resolvedEnrollments,
      );

    // ========================================
    // STEP 7: RETURN VALIDATED IMPORT DATA
    // ========================================

    return {
      fileName: workbook.fileName,

      fileHash: workbook.fileHash,

      rows: courseResult.rows,

      summary,

      resolvedEnrollments:
        courseResult.resolvedEnrollments,

      validationHash,
    };
  }

  // ========================================
  // GENERATE STUDENT IMPORT PREVIEW
  // ========================================

  async previewImport(
    buffer: Buffer,

    fileName: string,

    actorId: string,
  ): Promise<StudentImportPreview> {
    // ========================================
    // STEP 1: VALIDATE AUTHENTICATED ACTOR
    // ========================================

    this.validateActorId(
      actorId,
    );

    // ========================================
    // STEP 2: VALIDATE UPLOADED FILE
    // ========================================

    this.validateImportFileInput(
      buffer,

      fileName,
    );

    // ========================================
    // STEP 3: GET SECURITY CONFIGURATION
    // ========================================

    const signingSecret =
      this.getSigningSecret();

    // ========================================
    // STEP 4: CREATE STABLE FILE BUFFER
    // ========================================

    const stableBuffer =
      Buffer.from(buffer);

    // ========================================
    // STEP 5: COMPLETE FILE AND DATABASE
    // VALIDATION
    // ========================================

    const result =
      await this.validateImportFile(
        stableBuffer,

        fileName,
      );

    // ========================================
    // STEP 6: GENERATE SIGNED PREVIEW TOKEN
    // ========================================

    const previewToken =
      generateStudentImportToken(
        actorId,

        result.fileHash,

        result.validationHash,

        signingSecret,
      );

    // ========================================
    // STEP 7: RETURN IMPORT PREVIEW
    // ========================================

    return {
      fileName:
        result.fileName,

      fileHash:
        result.fileHash,

      previewToken:
        previewToken.token,

      summary:
        result.summary,

      rows:
        result.rows,

      generatedAt:
        previewToken.generatedAt,

      expiresAt:
        previewToken.expiresAt,
    };
  }

  // ========================================
  // CONFIRM STUDENT IMPORT
  // ========================================

  async confirmImport(
    buffer: Buffer,

    fileName: string,

    previewToken: string,

    actorId: string,
  ): Promise<StudentImportResult> {
    // ========================================
    // STEP 1: VALIDATE AUTHENTICATED ACTOR
    // ========================================

    this.validateActorId(
      actorId,
    );

    // ========================================
    // STEP 2: VALIDATE UPLOADED FILE
    // ========================================

    this.validateImportFileInput(
      buffer,

      fileName,
    );

    // ========================================
    // STEP 3: VALIDATE PREVIEW TOKEN INPUT
    // ========================================

    if (
      typeof previewToken !== 'string' ||

      !previewToken.trim() ||

      previewToken.length > 4096
    ) {
      throw new BadRequestException(
        'A valid student import preview token is required',
      );
    }

    // ========================================
    // STEP 4: GET SIGNING SECRET
    // ========================================

    const signingSecret =
      this.getSigningSecret();

    // ========================================
    // STEP 5: CREATE STABLE FILE BUFFER
    // ========================================

    const stableBuffer =
      Buffer.from(buffer);

    // ========================================
    // STEP 6: GENERATE ORIGINAL FILE HASH
    // ========================================

    const fileHash =
      generateStudentImportFileHash(
        stableBuffer,
      );

    // ========================================
    // STEP 7: VERIFY SIGNED PREVIEW TOKEN
    //
    // VERIFY:
    // - Token signature
    // - Token purpose and version
    // - Authenticated actor identity
    // - Original file hash
    // - Preview expiration
    // ========================================

    const verifiedToken =
      verifyStudentImportToken(
        previewToken,

        actorId,

        fileHash,

        signingSecret,
      );

    // ========================================
    // STEP 8: PARSE ORIGINAL EXCEL FILE
    // THROUGH SECURE WORKER
    // ========================================

    const workbook =
      await runStudentImportWorker(
        stableBuffer,

        fileName,
      );

    // ========================================
    // STEP 9: VERIFY PARSED FILE HASH
    // ========================================

    if (
      workbook.fileHash !== fileHash
    ) {
      throw new ConflictException(
        'Student import file integrity verification failed',
      );
    }

    // ========================================
    // STEP 10: REVALIDATE ORIGINAL STUDENT ROWS
    //
    // NEVER TRUST FRONTEND PREVIEW ROWS.
    //
    // DATABASE DUPLICATE AND COURSE VALIDATION
    // WILL BE EXECUTED INSIDE THE TRANSACTION.
    // ========================================

    const validatedRows =
      validateStudentImportRows(
        workbook,
      );

    // ========================================
    // STEP 11: RECHECK TOKEN EXPIRATION
    // AFTER EXCEL PROCESSING
    // ========================================

    if (
      verifiedToken.expiresAt <=
      Date.now()
    ) {
      throw new ConflictException(
        'Student import preview has expired. Generate a new preview.',
      );
    }

    // ========================================
    // STEP 12: EXECUTE DATABASE TRANSACTION
    //
    // TRANSACTION RESPONSIBILITIES:
    // - Prevent committed token replay
    // - Lock student identities
    // - Lock referenced courses and batches
    // - Revalidate database duplicates
    // - Revalidate course availability
    // - Verify approved validation hash
    // - Skip duplicate and invalid rows
    // - Create student records
    // - Create related records
    // - Create activity and event logs
    // - Finalize import history
    // - Commit or rollback all writes
    // ========================================

    const result =
      await executeStudentImportTransaction(
        this.dataSource,

        {
          importId:
            verifiedToken.previewId,

          fileName:
            workbook.fileName,

          fileHash,

          actorId,

          expectedValidationHash:
            verifiedToken.validationHash,

          expiresAt:
            verifiedToken.expiresAt,

          rows:
            validatedRows,
        },
      );

    // ========================================
    // STEP 13: RETURN COMMITTED IMPORT RESULT
    // ========================================

    return result;
  }
}