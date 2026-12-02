import {
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import {
  readFile,
} from 'node:fs/promises';

import {
  join,
} from 'node:path';

import {
  STUDENT_IMPORT_CONFIG,
} from './student-import.constants';

// ========================================
// TEMPLATE DOWNLOAD RESULT
// ========================================

export interface StudentImportTemplateResult {
  fileName: string;

  contentType: string;

  buffer: Buffer;
}

// ========================================
// GET STUDENT IMPORT EXCEL TEMPLATE
// ========================================

export async function getStudentImportTemplate():
  Promise<StudentImportTemplateResult> {
  // ========================================
  // STEP 1: RESOLVE TEMPLATE FILE PATH
  // ========================================

  const fileName =
    STUDENT_IMPORT_CONFIG.TEMPLATE_FILENAME;

  const templatePath = join(
    __dirname,

    '..',

    'templates',

    fileName,
  );

  // ========================================
  // STEP 2: READ TEMPLATE FILE
  // ========================================

  let buffer: Buffer;

  try {
    buffer = await readFile(
      templatePath,
    );
  } catch (error) {
    const fileError =
      error as NodeJS.ErrnoException;

    if (fileError.code === 'ENOENT') {
      throw new NotFoundException(
        'Student import template is unavailable',
      );
    }

    throw new InternalServerErrorException(
      'Student import template could not be loaded',
    );
  }

  // ========================================
  // STEP 3: VALIDATE TEMPLATE FILE SIZE
  // ========================================

  if (
    buffer.length === 0 ||

    buffer.length >
      STUDENT_IMPORT_CONFIG.MAX_FILE_SIZE
  ) {
    throw new InternalServerErrorException(
      'Invalid student import template file size',
    );
  }

  // ========================================
  // STEP 4: VALIDATE XLSX FILE SIGNATURE
  // ========================================

  if (
    buffer.length < 4 ||

    buffer[0] !== 0x50 ||

    buffer[1] !== 0x4b ||

    buffer[2] !== 0x03 ||

    buffer[3] !== 0x04
  ) {
    throw new InternalServerErrorException(
      'Invalid student import template format',
    );
  }

  // ========================================
  // STEP 5: RETURN DOWNLOADABLE TEMPLATE
  // ========================================

  return {
    fileName,

    contentType:
      STUDENT_IMPORT_CONFIG.MIME_TYPE,

    buffer,
  };
}