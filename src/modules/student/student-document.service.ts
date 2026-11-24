
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import {
  mkdir,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { DataSource, Repository } from 'typeorm';

import { Student } from './entities/student.entity';
import {
  StudentDocument,
  StudentDocumentStatus,
} from './entities/student-document.entity';
import { StudentActivity } from './entities/student-activity.entity';
import { User } from '../user/entities/user.entity';

const MAX_FILE_SIZE = 5 * 1024 * 1024;

type DocumentUpload = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

@Injectable()
export class StudentDocumentService {
  private readonly storageDirectory = join(
    process.cwd(),
    'private_uploads',
    'student-documents',
  );

  constructor(
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,

    @InjectRepository(StudentDocument)
    private readonly documentRepository:
      Repository<StudentDocument>,

    private readonly dataSource: DataSource,
  ) {}

  private async ensureStudent(studentId: string) {
    const student = await this.studentRepository.findOneBy({
      id: studentId,
    });

    if (!student) {
      throw new NotFoundException('Student not found');
    }

    return student;
  }

  private async ensureDocument(
    studentId: string,
    documentId: string,
  ) {
    const document = await this.documentRepository.findOne({
      where: {
        id: documentId,
        student: { id: studentId },
      },
    });

    if (!document) {
      throw new NotFoundException(
        'Student document not found',
      );
    }

    return document;
  }

  private toPublicDocument(document: StudentDocument) {
    const {
      storageKey,
      ...safeDocument
    } = document;

    return safeDocument;
  }

  private detectFileType(buffer: Buffer) {
    if (
      buffer.length >= 5 &&
      buffer.subarray(0, 5).toString('ascii') === '%PDF-'
    ) {
      return {
        extension: 'pdf',
        mimeType: 'application/pdf',
      };
    }

    if (
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    ) {
      return {
        extension: 'jpg',
        mimeType: 'image/jpeg',
      };
    }

    const pngSignature = Buffer.from([
      137, 80, 78, 71, 13, 10, 26, 10,
    ]);

    if (
      buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(pngSignature)
    ) {
      return {
        extension: 'png',
        mimeType: 'image/png',
      };
    }

    throw new BadRequestException(
      'Only valid PDF, JPG and PNG files are allowed',
    );
  }

  private getStoragePath(storageKey: string) {
    if (
      !/^[0-9a-f-]{36}\.(pdf|jpg|png)$/.test(storageKey)
    ) {
      throw new BadRequestException(
        'Invalid document storage key',
      );
    }

    return join(this.storageDirectory, storageKey);
  }

  // =====================================
  // DOCUMENT LIST
  // =====================================

  async findAll(studentId: string) {
    await this.ensureStudent(studentId);

    const documents = await this.documentRepository.find({
      where: {
        student: { id: studentId },
      },
      order: {
        createdAt: 'DESC',
      },
    });

    return documents.map((document) =>
      this.toPublicDocument(document),
    );
  }

  // =====================================
  // UPLOAD DOCUMENT
  // =====================================

  async upload(
    studentId: string,
    documentType: string,
    file: DocumentUpload | undefined,
    actorId: string,
  ) {
    const student = await this.ensureStudent(studentId);

    if (!file || !file.buffer) {
      throw new BadRequestException(
        'A document file is required',
      );
    }

    const normalizedType = documentType?.trim();

    if (
      !normalizedType ||
      normalizedType.length > 100
    ) {
      throw new BadRequestException(
        'Document type must contain 1 to 100 characters',
      );
    }

    if (
      !file.size ||
      file.size > MAX_FILE_SIZE ||
      file.buffer.length !== file.size
    ) {
      throw new BadRequestException(
        'Document size must be between 1 byte and 5 MB',
      );
    }

    const detected = this.detectFileType(file.buffer);

    if (
      detected.mimeType !== file.mimetype &&
      !(
        detected.extension === 'jpg' &&
        file.mimetype === 'image/jpg'
      )
    ) {
      throw new BadRequestException(
        'File content does not match its MIME type',
      );
    }

    const fileName =
      file.originalname
        .split(/[\\/]/)
        .pop()
        ?.replace(/[\x00-\x1f\x7f]/g, '')
        .trim()
        .slice(0, 255) ||
      `document.${detected.extension}`;

    const storageKey =
      `${randomUUID()}.${detected.extension}`;

    const filePath = this.getStoragePath(storageKey);

    await mkdir(this.storageDirectory, {
      recursive: true,
      mode: 0o700,
    });

    await writeFile(filePath, file.buffer, {
      flag: 'wx',
      mode: 0o600,
    });

    try {
      return await this.dataSource.transaction(
        async (manager) => {
          const document = manager.create(
            StudentDocument,
            {
              student,
              documentType: normalizedType,
              fileName,
              storageKey,
              mimeType: detected.mimeType,
              status: StudentDocumentStatus.PENDING,
              verificationNotes: null,
              verifiedBy: null,
              verifiedAt: null,
            },
          );

          const saved = await manager.save(
            StudentDocument,
            document,
          );

          const activity = manager.create(
            StudentActivity,
            {
              student,
              application: null,
              activityType: 'DOCUMENT_UPLOADED',
              description: 'Student document uploaded',
              metadata: {
                documentId: saved.id,
                documentType: normalizedType,
              },
              performedBy: {
                id: actorId,
              } as User,
            },
          );

          await manager.save(StudentActivity, activity);

          return {
            message: 'Document uploaded successfully',
            document: this.toPublicDocument(saved),
          };
        },
      );
    } catch (error) {
      await unlink(filePath).catch(() => undefined);
      throw error;
    }
  }

  // =====================================
  // SECURE DOWNLOAD
  // =====================================

  async getDownload(
    studentId: string,
    documentId: string,
  ) {
    const document = await this.ensureDocument(
      studentId,
      documentId,
    );

    const filePath = this.getStoragePath(
      document.storageKey,
    );

    let fileStats;

    try {
      fileStats = await stat(filePath);

      if (!fileStats.isFile()) {
        throw new Error('Not a regular file');
      }
    } catch {
      throw new NotFoundException(
        'Document file is not available',
      );
    }

    const extension =
      document.storageKey.split('.').pop() || 'pdf';

    return {
      filePath,
      mimeType:
        document.mimeType || 'application/octet-stream',
      fileSize: fileStats.size,
      downloadName:
        `student-document-${document.id}.${extension}`,
    };
  }

  // =====================================
  // VERIFY OR REJECT DOCUMENT
  // =====================================

  async review(
    studentId: string,
    documentId: string,
    status: StudentDocumentStatus,
    notes: string | undefined,
    actorId: string,
  ) {
    if (
      status !== StudentDocumentStatus.VERIFIED &&
      status !== StudentDocumentStatus.REJECTED
    ) {
      throw new BadRequestException(
        'Status must be VERIFIED or REJECTED',
      );
    }

    if (
      status === StudentDocumentStatus.REJECTED &&
      !notes?.trim()
    ) {
      throw new BadRequestException(
        'Verification notes are required when rejecting a document',
      );
    }

    if (notes && notes.length > 3000) {
      throw new BadRequestException(
        'Verification notes cannot exceed 3000 characters',
      );
    }

    return this.dataSource.transaction(
      async (manager) => {
        const document = await manager
          .getRepository(StudentDocument)
          .createQueryBuilder('document')
          .where('document.id = :documentId', {
            documentId,
          })
          .andWhere('document.student_id = :studentId', {
            studentId,
          })
          .setLock('pessimistic_write')
          .getOne();

        if (!document) {
          throw new NotFoundException(
            'Student document not found',
          );
        }

        if (
          document.status !== StudentDocumentStatus.PENDING
        ) {
          throw new ConflictException(
            'Only pending documents can be reviewed',
          );
        }

        document.status = status;
        document.verificationNotes =
          notes?.trim() || null;
        document.verifiedBy = {
          id: actorId,
        } as User;
        document.verifiedAt = new Date();

        await manager.save(
          StudentDocument,
          document,
        );

        const activity = manager.create(
          StudentActivity,
          {
            student: {
              id: studentId,
            } as Student,
            application: null,
            activityType:
              status === StudentDocumentStatus.VERIFIED
                ? 'DOCUMENT_VERIFIED'
                : 'DOCUMENT_REJECTED',
            description:
              status === StudentDocumentStatus.VERIFIED
                ? 'Student document verified'
                : 'Student document rejected',
            metadata: {
              documentId,
              documentType: document.documentType,
              status,
              notes: notes?.trim() || null,
            },
            performedBy: {
              id: actorId,
            } as User,
          },
        );

        await manager.save(StudentActivity, activity);

        return {
          message:
            status === StudentDocumentStatus.VERIFIED
              ? 'Document verified successfully'
              : 'Document rejected successfully',
          document: this.toPublicDocument(document),
        };
      },
    );
  }
}
