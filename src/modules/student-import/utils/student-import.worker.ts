import {
  parentPort,
  workerData,
} from 'node:worker_threads';

import {
  BadRequestException,
} from '@nestjs/common';

import {
  parseStudentImportExcel,
  ParsedStudentImportWorkbook,
} from './student-import.parser';

import {
  STUDENT_IMPORT_CONFIG,
} from './student-import.constants';

// =====================================
// WORKER INPUT
// =====================================

export interface StudentImportWorkerInput {
  buffer: Uint8Array;

  fileName: string;
}

// =====================================
// WORKER SUCCESS RESPONSE
// =====================================

export interface StudentImportWorkerSuccess {
  success: true;

  data: ParsedStudentImportWorkbook;
}

// =====================================
// WORKER ERROR RESPONSE
// =====================================

export interface StudentImportWorkerFailure {
  success: false;

  error: {
    code: string;

    message: string;

    details?: unknown;
  };
}

// =====================================
// WORKER RESPONSE TYPE
// =====================================

export type StudentImportWorkerResponse =
  | StudentImportWorkerSuccess
  | StudentImportWorkerFailure;

// =====================================
// VALIDATE WORKER INPUT
// =====================================

function validateWorkerInput(
  input: unknown,
): StudentImportWorkerInput {
  if (
    input === null ||
    typeof input !== 'object'
  ) {
    throw new BadRequestException(
      'Invalid Excel worker input',
    );
  }

  const data =
    input as Partial<StudentImportWorkerInput>;

  // =====================================
  // VALIDATE FILE BUFFER
  // =====================================

  if (
    !(data.buffer instanceof Uint8Array) ||
    data.buffer.byteLength === 0
  ) {
    throw new BadRequestException(
      'Invalid Excel file buffer',
    );
  }

  if (
    data.buffer.byteLength >
    STUDENT_IMPORT_CONFIG.MAX_FILE_SIZE
  ) {
    throw new BadRequestException(
      'Excel file cannot exceed 5 MB',
    );
  }

  // =====================================
  // VALIDATE FILE NAME
  // =====================================

  if (
    typeof data.fileName !== 'string' ||
    !data.fileName.trim()
  ) {
    throw new BadRequestException(
      'Excel file name is required',
    );
  }

  return {
    buffer: data.buffer,

    fileName: data.fileName,
  };
}

// =====================================
// BUILD SAFE ERROR RESPONSE
// =====================================

function buildWorkerError(
  error: unknown,
): StudentImportWorkerFailure {
  // Preserve known validation errors.

  if (
    error instanceof BadRequestException
  ) {
    const response =
      error.getResponse();

    let message =
      'Excel file validation failed';

    let details: unknown;

    if (typeof response === 'string') {
      message = response;
    } else if (
      response !== null &&
      typeof response === 'object'
    ) {
      const result =
        response as Record<string, unknown>;

      if (
        typeof result.message === 'string'
      ) {
        message = result.message;
      }

      // Preserve missing header details.

      if (
        Array.isArray(result.missingHeaders)
      ) {
        details = {
          missingHeaders:
            result.missingHeaders,
        };
      }
    }

    return {
      success: false,

      error: {
        code: 'EXCEL_VALIDATION_FAILED',

        message,

        details,
      },
    };
  }

  // Do not expose internal errors,
  // stack traces or server information.

  return {
    success: false,

    error: {
      code: 'EXCEL_PROCESSING_FAILED',

      message:
        'Unable to process the Excel file. Please use the official import template.',
    },
  };
}

// =====================================
// EXECUTE EXCEL PROCESSING
// =====================================

async function executeWorker(): Promise<void> {
  if (!parentPort) {
    return;
  }

  const port = parentPort;

  try {
    // =====================================
    // VALIDATE WORKER INPUT
    // =====================================

    const input =
      validateWorkerInput(workerData);

    // =====================================
    // CONVERT TO NODE BUFFER
    // =====================================

    const buffer = Buffer.from(
      input.buffer.buffer,

      input.buffer.byteOffset,

      input.buffer.byteLength,
    );

    // =====================================
    // RUN SECURE EXCEL PARSER
    // =====================================

    const parsedWorkbook =
      await parseStudentImportExcel(
        buffer,

        input.fileName,
      );

    // =====================================
    // BUILD SUCCESS RESPONSE
    // =====================================

    const response:
      StudentImportWorkerSuccess = {
        success: true,

        data: parsedWorkbook,
      };

    // =====================================
    // SEND RESULT TO MAIN THREAD
    // =====================================

    port.postMessage(response);
  } catch (error) {
    const response =
      buildWorkerError(error);

    port.postMessage(response);
  } finally {
    port.close();
  }
}

// =====================================
// START WORKER
// =====================================

if (parentPort) {
  void executeWorker();
}