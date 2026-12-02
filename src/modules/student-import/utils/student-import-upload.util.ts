import {
  BadRequestException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';

import type {
  MulterOptions,
} from '@nestjs/platform-express/multer/interfaces/multer-options.interface';

import {
  STUDENT_IMPORT_CONFIG,
} from './student-import.constants';

// =====================================
// MULTIPART UPLOAD CONFIGURATION
// =====================================

export const STUDENT_IMPORT_UPLOAD_LIMITS = {
  FILE_FIELD_NAME: 'file',

  TOKEN_FIELD_NAME: 'previewToken',

  MAX_FILES: 1,

  MAX_FIELD_NAME_SIZE: 64,

  MAX_FIELD_SIZE: 4096,

  MAX_FILENAME_LENGTH: 255,

  MAX_HEADER_PAIRS: 100,
} as const;

// =====================================
// ALLOWED EXCEL MIME TYPES
// =====================================

const ALLOWED_EXCEL_MIME_TYPES =
  new Set<string>([
    STUDENT_IMPORT_CONFIG.MIME_TYPE,

    'application/octet-stream',
  ]);

// =====================================
// UPLOAD MODE
// =====================================

export type StudentImportUploadMode =
  | 'preview'
  | 'confirm';

// =====================================
// VALIDATE EXCEL FILE NAME
// =====================================

function validateUploadFileName(
  fileName: string,
): void {
  if (
    typeof fileName !== 'string' ||

    !fileName.trim() ||

    fileName.length >
      STUDENT_IMPORT_UPLOAD_LIMITS
        .MAX_FILENAME_LENGTH ||

    /[\u0000-\u001f\u007f]/.test(fileName) ||

    fileName.includes('/') ||

    fileName.includes('\\')
  ) {
    throw new BadRequestException(
      'Invalid Excel file name',
    );
  }

  if (
    !fileName
      .toLowerCase()
      .endsWith(
        STUDENT_IMPORT_CONFIG
          .ALLOWED_EXTENSION,
      )
  ) {
    throw new BadRequestException(
      'Only .xlsx Excel files are allowed',
    );
  }
}

// =====================================
// VALIDATE EXCEL MIME TYPE
// =====================================

function validateUploadMimeType(
  mimeType: string,
): void {
  if (
    typeof mimeType !== 'string' ||
    !ALLOWED_EXCEL_MIME_TYPES.has(
      mimeType.trim().toLowerCase(),
    )
  ) {
    throw new UnsupportedMediaTypeException(
      'Unsupported Excel file type',
    );
  }
}

// =====================================
// CREATE SECURE MULTER OPTIONS
// =====================================

export function createStudentImportUploadOptions(
  mode: StudentImportUploadMode,
): MulterOptions {
  const isConfirm = mode === 'confirm';

  return {
    // No disk destination is configured.
    // Multer uses its default memory storage.

    preservePath: false,

    // =====================================
    // MULTIPART RESOURCE LIMITS
    // =====================================

    limits: {
      fileSize:
        STUDENT_IMPORT_CONFIG.MAX_FILE_SIZE + 1,

      files:
        STUDENT_IMPORT_UPLOAD_LIMITS
          .MAX_FILES,

      fields:
        isConfirm ? 1 : 0,

      parts:
        isConfirm ? 3 : 2,

      fieldNameSize:
        STUDENT_IMPORT_UPLOAD_LIMITS
          .MAX_FIELD_NAME_SIZE,

      fieldSize:
        STUDENT_IMPORT_UPLOAD_LIMITS
          .MAX_FIELD_SIZE,

      headerPairs:
        STUDENT_IMPORT_UPLOAD_LIMITS
          .MAX_HEADER_PAIRS,
    },

    // =====================================
    // PRE-UPLOAD FILE FILTER
    // =====================================

    fileFilter: (
      _request,
      file,
      callback,
    ) => {
      try {
        // =====================================
        // VALIDATE EXPECTED FILE FIELD
        // =====================================

        if (
          file.fieldname !==
          STUDENT_IMPORT_UPLOAD_LIMITS
            .FILE_FIELD_NAME
        ) {
          throw new BadRequestException(
            'Unexpected Excel upload field',
          );
        }

        // =====================================
        // VALIDATE FILE NAME
        // =====================================

        validateUploadFileName(
          file.originalname,
        );

        // =====================================
        // VALIDATE DECLARED MIME TYPE
        // =====================================

        validateUploadMimeType(
          file.mimetype,
        );

        // Accept the file for bounded
        // multipart processing.

        callback(null, true);
      } catch (error) {
        const uploadError =
          error instanceof Error
            ? error
            : new BadRequestException(
                'Invalid Excel upload',
              );

        callback(uploadError, false);
      }
    },
  };
}

// =====================================
// PREVIEW UPLOAD OPTIONS
// =====================================

export const STUDENT_IMPORT_PREVIEW_UPLOAD_OPTIONS =
  createStudentImportUploadOptions(
    'preview',
  );

// =====================================
// CONFIRM UPLOAD OPTIONS
// =====================================

export const STUDENT_IMPORT_CONFIRM_UPLOAD_OPTIONS =
  createStudentImportUploadOptions(
    'confirm',
  );

// =====================================
// VALIDATE COMPLETED UPLOAD
// =====================================

export function validateStudentImportUploadedFile(
  file: Express.Multer.File | undefined,
): Express.Multer.File {
  // =====================================
  // REQUIRED FILE
  // =====================================

  if (!file) {
    throw new BadRequestException(
      'Excel file is required',
    );
  }

  // =====================================
  // VALIDATE FILE FIELD
  // =====================================

  if (
    file.fieldname !==
    STUDENT_IMPORT_UPLOAD_LIMITS
      .FILE_FIELD_NAME
  ) {
    throw new BadRequestException(
      'Unexpected Excel upload field',
    );
  }

  // =====================================
  // REVALIDATE FILE METADATA
  // =====================================

  validateUploadFileName(
    file.originalname,
  );

  validateUploadMimeType(
    file.mimetype,
  );

  // =====================================
  // VALIDATE MEMORY BUFFER
  // =====================================

  if (
    !Buffer.isBuffer(file.buffer) ||

    file.buffer.length === 0
  ) {
    throw new BadRequestException(
      'Excel file is empty',
    );
  }

  // =====================================
  // VALIDATE ACTUAL FILE SIZE
  // =====================================

  if (
    file.buffer.length >
    STUDENT_IMPORT_CONFIG.MAX_FILE_SIZE
  ) {
    throw new PayloadTooLargeException(
      'Excel file cannot exceed 5 MB',
    );
  }

  // =====================================
  // VERIFY FILE SIZE CONSISTENCY
  // =====================================

  if (
    !Number.isSafeInteger(file.size) ||

    file.size !== file.buffer.length
  ) {
    throw new BadRequestException(
      'Excel file size verification failed',
    );
  }

  // =====================================
  // VALIDATE XLSX ZIP SIGNATURE
  // =====================================

  const buffer = file.buffer;

  if (
    buffer.length < 4 ||

    buffer[0] !== 0x50 ||

    buffer[1] !== 0x4b ||

    buffer[2] !== 0x03 ||

    buffer[3] !== 0x04
  ) {
    throw new BadRequestException(
      'Invalid Excel file signature',
    );
  }

  return file;
}

// =====================================
// VALIDATE PREVIEW MULTIPART BODY
// =====================================

export function validateStudentImportPreviewBody(
  body: unknown,
): void {
  if (
    body === null ||
    body === undefined
  ) {
    return;
  }

  if (
    typeof body !== 'object' ||
    Array.isArray(body)
  ) {
    throw new BadRequestException(
      'Invalid import preview request body',
    );
  }

  if (Object.keys(body).length > 0) {
    throw new BadRequestException(
      'Preview request must contain only the Excel file',
    );
  }
}

// =====================================
// VALIDATE CONFIRM MULTIPART BODY
// =====================================

export function validateStudentImportConfirmBody(
  body: unknown,
): string {
  if (
    body === null ||

    typeof body !== 'object' ||

    Array.isArray(body)
  ) {
    throw new BadRequestException(
      'Invalid import confirmation request body',
    );
  }

  const fields =
    body as Record<string, unknown>;

  const keys =
    Object.keys(fields);

  // =====================================
  // ALLOW ONLY PREVIEW TOKEN FIELD
  // =====================================

  if (
    keys.length !== 1 ||

    keys[0] !==
      STUDENT_IMPORT_UPLOAD_LIMITS
        .TOKEN_FIELD_NAME
  ) {
    throw new BadRequestException(
      'Confirm request must contain only the preview token and Excel file',
    );
  }

  const previewToken =
    fields[
      STUDENT_IMPORT_UPLOAD_LIMITS
        .TOKEN_FIELD_NAME
    ];

  // =====================================
  // VALIDATE PREVIEW TOKEN
  // =====================================

  if (
    typeof previewToken !== 'string' ||

    !previewToken ||

    previewToken.length >
      STUDENT_IMPORT_UPLOAD_LIMITS
        .MAX_FIELD_SIZE ||

    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(
      previewToken,
    )
  ) {
    throw new BadRequestException(
      'Invalid import preview token',
    );
  }

  return previewToken;
}