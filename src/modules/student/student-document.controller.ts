
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';

import {
  IsEnum,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

import { createReadStream } from 'node:fs';

import { StudentDocumentService } from './student-document.service';

import { StudentDocumentStatus } from './entities/student-document.entity';

import { Roles } from '../../common/decorators/roles.decorator';
import { SystemRole } from '../permission/entities/role.entity';

class UploadStudentDocumentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  documentType: string;
}

class ReviewStudentDocumentDto {
  @IsEnum(StudentDocumentStatus)
  status: StudentDocumentStatus;

  @IsString()
  @MaxLength(3000)
  @MinLength(1)
  notes: string;
}

type AuthenticatedRequest = {
  user: {
    id: string;
    email: string;
    role: string;
  };
};

type UploadedDocumentFile = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

// =====================================
// SUPER ADMIN + ADMIN ACCESS
// =====================================

@Roles(SystemRole.SUPER_ADMIN, SystemRole.ADMIN)
@Controller('students/:studentId/documents')
export class StudentDocumentController {
  constructor(
    private readonly documentService:
      StudentDocumentService,
  ) {}

  // =====================================
  // LIST DOCUMENTS
  // =====================================

  @Get()
  findAll(
    @Param('studentId', ParseUUIDPipe)
    studentId: string,
  ) {
    return this.documentService.findAll(studentId);
  }

  // =====================================
  // UPLOAD DOCUMENT
  // =====================================

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1,
      },
    }),
  )
  upload(
    @Param('studentId', ParseUUIDPipe)
    studentId: string,

    @Body()
    dto: UploadStudentDocumentDto,

    @UploadedFile()
    file: UploadedDocumentFile,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.documentService.upload(
      studentId,
      dto.documentType,
      file,
      request.user.id,
    );
  }

  // =====================================
  // SECURE DOCUMENT DOWNLOAD
  // =====================================

  @Get(':documentId/download')
  async download(
    @Param('studentId', ParseUUIDPipe)
    studentId: string,

    @Param('documentId', ParseUUIDPipe)
    documentId: string,
  ) {
    const document =
      await this.documentService.getDownload(
        studentId,
        documentId,
      );

    return new StreamableFile(
      createReadStream(document.filePath),
      {
        type: document.mimeType,
        disposition:
          `attachment; filename="${document.downloadName}"`,
        length: document.fileSize,
      },
    );
  }

  // =====================================
  // VERIFY / REJECT
  // =====================================

  @Post(':documentId/review')
  review(
    @Param('studentId', ParseUUIDPipe)
    studentId: string,

    @Param('documentId', ParseUUIDPipe)
    documentId: string,

    @Body()
    dto: ReviewStudentDocumentDto,

    @Req()
    request: AuthenticatedRequest,
  ) {
    return this.documentService.review(
      studentId,
      documentId,
      dto.status,
      dto.notes,
      request.user.id,
    );
  }
}
