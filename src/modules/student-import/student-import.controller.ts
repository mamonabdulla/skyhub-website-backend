import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  StreamableFile,
} from '@nestjs/common';

import {
  FileInterceptor,
} from '@nestjs/platform-express';

import {
  Throttle,
} from '@nestjs/throttler';

import type { Response } from 'express';

import {
  ApiTags,
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
} from '@nestjs/swagger';

import {
  Roles,
} from '../../common/decorators/roles.decorator';

import {
  SystemRole,
} from '../permission/entities/role.entity';

import {
  StudentImportService,
} from './student-import.service';

import {
  StudentImportHistoryService,
} from './student-import-history.service';

import {
  StudentImportThrottlerGuard,
} from './guards/student-import-throttler.guard';

import {
  StudentImportConcurrencyInterceptor,
} from './interceptors/student-import-concurrency.interceptor';

import {
  STUDENT_IMPORT_PREVIEW_UPLOAD_OPTIONS,
  STUDENT_IMPORT_CONFIRM_UPLOAD_OPTIONS,
  validateStudentImportUploadedFile,
  validateStudentImportPreviewBody,
  validateStudentImportConfirmBody,
} from './utils/student-import-upload.util';

import {
  getStudentImportTemplate,
} from './utils/student-import-template.util';

// ========================================
// AUTHENTICATED REQUEST TYPE
// ========================================

type AuthenticatedRequest = {
  user: {
    id: string;
    email: string;
    role: string;
  };
};

// ========================================
// STUDENT IMPORT CONTROLLER
// ========================================

@ApiTags('Student Import')
@ApiBearerAuth()

@Roles(
  SystemRole.SUPER_ADMIN,
  SystemRole.ADMIN,
)

@UseGuards(
  StudentImportThrottlerGuard,
)

@Controller('student-import')
export class StudentImportController {
  constructor(
    private readonly studentImportService:
      StudentImportService,

    private readonly studentImportHistoryService:
      StudentImportHistoryService,
  ) {}

  // ========================================
  // DOWNLOAD STUDENT IMPORT TEMPLATE
  //
  // GET /student-import/template
  // ========================================

  @Get('template')

  @ApiOperation({
    summary:
      'Download the standard student import Excel template',
  })

  @Throttle({
    default: {
      limit: 10,
      ttl: 60000,
    },
  })

  async downloadTemplate(
    @Res({ passthrough: true })
    response: Response,
  ): Promise<StreamableFile> {
    // LOAD ORIGINAL EXCEL TEMPLATE

    const template =
      await getStudentImportTemplate();

    // PREVENT RESPONSE CACHING

    response.setHeader(
      'Cache-Control',

      'no-store',
    );

    // PREVENT CONTENT TYPE SNIFFING

    response.setHeader(
      'X-Content-Type-Options',

      'nosniff',
    );

    // RETURN DOWNLOADABLE EXCEL FILE

    return new StreamableFile(
      template.buffer,

      {
        type:
          template.contentType,

        disposition:
          `attachment; filename="${template.fileName}"`,

        length:
          template.buffer.length,
      },
    );
  }

  // ========================================
  // PREVIEW STUDENT IMPORT
  //
  // POST /student-import/preview
  //
  // Multipart form:
  // file: Excel workbook
  // ========================================

  @Post('preview')

  @HttpCode(HttpStatus.OK)

  @Header(
    'Cache-Control',
    'no-store',
  )

  @ApiConsumes(
    'multipart/form-data',
  )

  @ApiOperation({
    summary:
      'Validate Excel file and generate student import preview',
  })

  @Throttle({
    default: {
      limit: 5,
      ttl: 60000,
    },
  })

  @UseInterceptors(
    StudentImportConcurrencyInterceptor,

    FileInterceptor(
      'file',

      STUDENT_IMPORT_PREVIEW_UPLOAD_OPTIONS,
    ),
  )

  async previewImport(
    @UploadedFile()
    file: Express.Multer.File,

    @Body()
    body: Record<string, unknown>,

    @Req()
    req: AuthenticatedRequest,
  ) {
    // VALIDATE UPLOADED EXCEL FILE

    validateStudentImportUploadedFile(
      file,
    );

    // PREVIEW DOES NOT ACCEPT EXTRA FIELDS

    validateStudentImportPreviewBody(
      body,
    );

    // GENERATE STUDENT IMPORT PREVIEW

    return this.studentImportService
      .previewImport(
        file.buffer,

        file.originalname,

        req.user.id,
      );
  }

  // ========================================
  // CONFIRM STUDENT IMPORT
  //
  // POST /student-import/confirm
  //
  // Multipart form:
  // file: Original Excel workbook
  // previewToken: Signed preview token
  // ========================================

  @Post('confirm')

  @HttpCode(HttpStatus.OK)

  @Header(
    'Cache-Control',
    'no-store',
  )

  @ApiConsumes(
    'multipart/form-data',
  )

  @ApiOperation({
    summary:
      'Confirm validated student import and save database records',
  })

  @Throttle({
    default: {
      limit: 2,
      ttl: 60000,
    },
  })

  @UseInterceptors(
    StudentImportConcurrencyInterceptor,

    FileInterceptor(
      'file',

      STUDENT_IMPORT_CONFIRM_UPLOAD_OPTIONS,
    ),
  )

  async confirmImport(
    @UploadedFile()
    file: Express.Multer.File,

    @Body()
    body: Record<string, unknown>,

    @Req()
    req: AuthenticatedRequest,
  ) {
    // VALIDATE ORIGINAL EXCEL FILE

    validateStudentImportUploadedFile(
      file,
    );

    // VALIDATE CONFIRM REQUEST BODY

    validateStudentImportConfirmBody(
      body,
    );

    // EXTRACT VALIDATED PREVIEW TOKEN

    const previewToken =
      body.previewToken as string;

    // EXECUTE CONFIRMED STUDENT IMPORT

    return this.studentImportService
      .confirmImport(
        file.buffer,

        file.originalname,

        previewToken,

        req.user.id,
      );
  }

  // ========================================
  // LIST STUDENT IMPORT HISTORY
  //
  // GET /student-import/history
  //
  // Query:
  // page
  // limit
  // status
  // ========================================

  @Get('history')

  @Header(
    'Cache-Control',
    'no-store',
  )

  @ApiOperation({
    summary:
      'Get paginated student import history',
  })

  @Throttle({
    default: {
      limit: 30,
      ttl: 60000,
    },
  })

  async listHistories(
    @Query('page')
    page?: string,

    @Query('limit')
    limit?: string,

    @Query('status')
    status?: string,
  ) {
    return this.studentImportHistoryService
      .listHistories({
        page,

        limit,

        status,
      });
  }

  // ========================================
  // GET INDIVIDUAL IMPORT DETAILS
  //
  // GET /student-import/history/:importId
  // ========================================

  @Get('history/:importId')

  @Header(
    'Cache-Control',
    'no-store',
  )

  @ApiOperation({
    summary:
      'Get individual student import details',
  })

  @Throttle({
    default: {
      limit: 30,
      ttl: 60000,
    },
  })

  async getHistory(
    @Param('importId')
    importId: string,
  ) {
    return this.studentImportHistoryService
      .getHistory(
        importId,
      );
  }

  // ========================================
  // DOWNLOAD IMPORT ERROR REPORT
  //
  // GET
  // /student-import/history/:importId/error-report
  // ========================================

  @Get(
    'history/:importId/error-report',
  )

  @ApiOperation({
    summary:
      'Download student import error report as CSV',
  })

  @Throttle({
    default: {
      limit: 10,
      ttl: 60000,
    },
  })

  async downloadErrorReport(
    @Param('importId')
    importId: string,

    @Res({ passthrough: true })
    response: Response,
  ): Promise<StreamableFile> {
    // GENERATE SAFE CSV REPORT

    const report =
      await this.studentImportHistoryService
        .generateErrorReport(
          importId,
        );

    // PREVENT SENSITIVE RESPONSE CACHING

    response.setHeader(
      'Cache-Control',

      'no-store',
    );

    response.setHeader(
      'X-Content-Type-Options',

      'nosniff',
    );

    // RETURN DOWNLOADABLE FILE

    return new StreamableFile(
      report.buffer,

      {
        type:
          report.contentType,

        disposition:
          `attachment; filename="${report.fileName}"`,

        length:
          report.buffer.length,
      },
    );
  }
}