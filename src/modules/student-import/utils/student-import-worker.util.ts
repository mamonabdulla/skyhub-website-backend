import {
  BadRequestException,
  ServiceUnavailableException,
  RequestTimeoutException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';

import {
  Worker,
  isMainThread,
} from 'node:worker_threads';

import { join } from 'node:path';

import { existsSync } from 'node:fs';

import {
  STUDENT_IMPORT_CONFIG,
} from './student-import.constants';

import type {
  ParsedStudentImportWorkbook,
} from './student-import.parser';

import type {
  StudentImportWorkerInput,
  StudentImportWorkerResponse,
} from './student-import.worker';

// =====================================
// WORKER RESOURCE LIMITS
// =====================================

export const STUDENT_IMPORT_WORKER_LIMITS = {
  MAX_OLD_GENERATION_SIZE_MB: 128,

  MAX_YOUNG_GENERATION_SIZE_MB: 32,

  STACK_SIZE_MB: 4,

  PROCESSING_TIMEOUT_MS: 30_000,

  MAX_CONCURRENT_WORKERS: 1,
} as const;

// =====================================
// ACTIVE WORKER COUNTER
// =====================================

let activeWorkers = 0;

// =====================================
// GET ACTIVE WORKER COUNT
// =====================================

export function getActiveStudentImportWorkers(): number {
  return activeWorkers;
}

// =====================================
// CHECK WORKER AVAILABILITY
// =====================================

export function isStudentImportWorkerAvailable(): boolean {
  return (
    activeWorkers <
    STUDENT_IMPORT_WORKER_LIMITS
      .MAX_CONCURRENT_WORKERS
  );
}

// =====================================
// VALIDATE WORKER REQUEST
// =====================================

function validateWorkerRequest(
  buffer: Buffer,
  fileName: string,
): void {
  if (!isMainThread) {
    throw new ServiceUnavailableException(
      'Excel worker must be started from the main application thread',
    );
  }

  // =====================================
  // VALIDATE BUFFER
  // =====================================

  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0
  ) {
    throw new BadRequestException(
      'Excel file is empty',
    );
  }

  if (
    buffer.length >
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
    typeof fileName !== 'string' ||
    !fileName.trim() ||
    fileName.length > 255 ||
    /[\u0000-\u001f\u007f]/.test(fileName) ||
    fileName.includes('/') ||
    fileName.includes('\\')
  ) {
    throw new BadRequestException(
      'Invalid Excel file name',
    );
  }

  // =====================================
  // VALIDATE FILE EXTENSION
  // =====================================

  if (
    !fileName
      .toLowerCase()
      .endsWith(
        STUDENT_IMPORT_CONFIG.ALLOWED_EXTENSION,
      )
  ) {
    throw new BadRequestException(
      'Only .xlsx Excel files are allowed',
    );
  }

  // =====================================
  // VALIDATE ZIP SIGNATURE
  // =====================================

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
}

// =====================================
// VALIDATE WORKER RESPONSE
// =====================================

function isValidWorkerResponse(
  value: unknown,
): value is StudentImportWorkerResponse {
  if (
    value === null ||
    typeof value !== 'object'
  ) {
    return false;
  }

  const response =
    value as Record<string, unknown>;

  // =====================================
  // SUCCESS RESPONSE
  // =====================================

  if (response.success === true) {
    if (
      response.data === null ||
      typeof response.data !== 'object'
    ) {
      return false;
    }

    const data =
      response.data as Record<string, unknown>;

    return (
      typeof data.fileName === 'string' &&

      typeof data.fileHash === 'string' &&

      /^[a-f0-9]{64}$/.test(
        data.fileHash,
      ) &&

      typeof data.totalRows === 'number' &&

      Number.isSafeInteger(
        data.totalRows,
      ) &&

      data.totalRows > 0 &&

      data.totalRows <=
        STUDENT_IMPORT_CONFIG.MAX_ROWS &&

      Array.isArray(data.rows) &&

      data.rows.length ===
        data.totalRows
    );
  }

  // =====================================
  // FAILURE RESPONSE
  // =====================================

  if (response.success === false) {
    if (
      response.error === null ||
      typeof response.error !== 'object'
    ) {
      return false;
    }

    const error =
      response.error as Record<string, unknown>;

    return (
      typeof error.code === 'string' &&

      typeof error.message === 'string'
    );
  }

  return false;
}

// =====================================
// GET COMPILED WORKER FILE
// =====================================

function getStudentImportWorkerPath(): string {
  const workerPath = join(
    __dirname,
    'student-import.worker.js',
  );

  if (!existsSync(workerPath)) {
    throw new ServiceUnavailableException(
      'Excel processing worker is unavailable',
    );
  }

  return workerPath;
}

// =====================================
// RUN STUDENT IMPORT WORKER
// =====================================

export async function runStudentImportWorker(
  buffer: Buffer,
  fileName: string,
): Promise<ParsedStudentImportWorkbook> {
  // =====================================
  // STEP 1: VALIDATE REQUEST
  // =====================================

  validateWorkerRequest(
    buffer,
    fileName,
  );

  // =====================================
  // STEP 2: CHECK CONCURRENT WORKERS
  // =====================================

  if (
    !isStudentImportWorkerAvailable()
  ) {
    throw new HttpException(
      'Another Excel file is currently being processed. Please try again shortly.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  // =====================================
  // STEP 3: GET WORKER FILE PATH
  // =====================================

  const workerPath =
    getStudentImportWorkerPath();

  // =====================================
  // STEP 4: RESERVE WORKER SLOT
  // =====================================

  activeWorkers++;

  let worker: Worker;

  try {
    // =====================================
    // CREATE INDEPENDENT TRANSFER BUFFER
    // =====================================

    const transferableBuffer =
      new Uint8Array(buffer);

    const workerInput:
      StudentImportWorkerInput = {
        buffer: transferableBuffer,

        fileName,
      };

    // =====================================
    // STEP 5: START WORKER THREAD
    // =====================================

    worker = new Worker(
      workerPath,

      {
        workerData: workerInput,

        transferList: [
          transferableBuffer.buffer,
        ],

        // Do not inherit application secrets.

        env: {},

        // Do not inherit runtime flags.

        execArgv: [],

        // V8 worker resource limits.

        resourceLimits: {
          maxOldGenerationSizeMb:
            STUDENT_IMPORT_WORKER_LIMITS
              .MAX_OLD_GENERATION_SIZE_MB,

          maxYoungGenerationSizeMb:
            STUDENT_IMPORT_WORKER_LIMITS
              .MAX_YOUNG_GENERATION_SIZE_MB,

          stackSizeMb:
            STUDENT_IMPORT_WORKER_LIMITS
              .STACK_SIZE_MB,
        },
      },
    );
  } catch {
    activeWorkers--;

    throw new ServiceUnavailableException(
      'Unable to initialize Excel processing worker',
    );
  }

  // =====================================
  // STEP 6: HANDLE WORKER LIFECYCLE
  // =====================================

  return new Promise<
    ParsedStudentImportWorkbook
  >((resolve, reject) => {
    let settled = false;

    let exited = false;

    let slotReleased = false;

    let terminationRequested = false;

    // =====================================
    // RELEASE WORKER SLOT
    // =====================================

    function releaseWorkerSlot(): void {
      if (slotReleased) {
        return;
      }

      slotReleased = true;

      activeWorkers = Math.max(
        0,
        activeWorkers - 1,
      );
    }

    // =====================================
    // TERMINATE WORKER
    // =====================================

    function terminateWorker(): void {
      if (
        exited ||
        terminationRequested
      ) {
        return;
      }

      terminationRequested = true;

      void worker
        .terminate()
        .catch(() => {
          // Keep the worker slot reserved
          // until the actual exit event.
        });
    }

    // =====================================
    // CLEANUP PROCESSING TIMEOUT
    // =====================================

    function cleanupTimeout(): void {
      clearTimeout(timeout);
    }

    // =====================================
    // HANDLE SUCCESS
    // =====================================

    function complete(
      data: ParsedStudentImportWorkbook,
    ): void {
      if (settled) {
        return;
      }

      settled = true;

      cleanupTimeout();

      terminateWorker();

      resolve(data);
    }

    // =====================================
    // HANDLE FAILURE
    // =====================================

    function fail(
      error: Error,
    ): void {
      if (settled) {
        return;
      }

      settled = true;

      cleanupTimeout();

      terminateWorker();

      reject(error);
    }

    // =====================================
    // STEP 7: PROCESSING TIMEOUT
    // =====================================

    const timeout = setTimeout(
      () => {
        fail(
          new RequestTimeoutException(
            'Excel processing exceeded the maximum allowed time',
          ),
        );
      },

      STUDENT_IMPORT_WORKER_LIMITS
        .PROCESSING_TIMEOUT_MS,
    );

    // =====================================
    // STEP 8: WORKER MESSAGE HANDLER
    // =====================================

    worker.on(
      'message',

      (message: unknown) => {
        if (settled) {
          return;
        }

        if (
          !isValidWorkerResponse(message)
        ) {
          fail(
            new ServiceUnavailableException(
              'Invalid Excel processing worker response',
            ),
          );

          return;
        }

        // =====================================
        // SUCCESSFUL WORKER RESPONSE
        // =====================================

        if (message.success === true) {
          if (
            message.data.fileName !==
            fileName
          ) {
            fail(
              new ServiceUnavailableException(
                'Excel processing response does not match the request',
              ),
            );

            return;
          }

          complete(message.data);

          return;
        }

        // =====================================
        // EXCEL VALIDATION FAILURE
        // =====================================

        if (
          message.error.code ===
          'EXCEL_VALIDATION_FAILED'
        ) {
          const details =
            message.error.details;

          const missingHeaders =
            details !== null &&
            typeof details === 'object' &&
            'missingHeaders' in details &&
            Array.isArray(
              details.missingHeaders,
            )
              ? details.missingHeaders
              : undefined;

          fail(
            new BadRequestException({
              message:
                message.error.message,

              code:
                message.error.code,

              ...(missingHeaders
                ? { missingHeaders }
                : {}),
            }),
          );

          return;
        }

        // =====================================
        // INTERNAL PROCESSING FAILURE
        // =====================================

        fail(
          new ServiceUnavailableException(
            'Unable to process the Excel file',
          ),
        );
      },
    );

    // =====================================
    // STEP 9: WORKER MESSAGE ERROR
    // =====================================

    worker.on(
      'messageerror',

      () => {
        fail(
          new ServiceUnavailableException(
            'Unable to read Excel processing result',
          ),
        );
      },
    );

    // =====================================
    // STEP 10: WORKER RUNTIME ERROR
    // =====================================

    worker.on(
      'error',

      (error: Error) => {
        const errorCode = (
          error as NodeJS.ErrnoException
        ).code;

        // =====================================
        // WORKER HEAP LIMIT EXCEEDED
        // =====================================

        if (
          errorCode ===
          'ERR_WORKER_OUT_OF_MEMORY'
        ) {
          fail(
            new BadRequestException(
              'Excel file exceeds the allowed processing memory limit',
            ),
          );

          return;
        }

        // Never expose server stack traces.

        fail(
          new ServiceUnavailableException(
            'Excel processing worker encountered an unexpected error',
          ),
        );
      },
    );

    // =====================================
    // STEP 11: WORKER EXIT HANDLER
    // =====================================

    worker.once(
      'exit',

      () => {
        exited = true;

        cleanupTimeout();

        // Release concurrency slot only
        // after the worker has stopped.

        releaseWorkerSlot();

        if (!settled) {
          fail(
            new ServiceUnavailableException(
              'Excel processing worker stopped before completing the request',
            ),
          );
        }
      },
    );
  });
}