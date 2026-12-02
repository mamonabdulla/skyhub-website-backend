import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  HttpException,
  HttpStatus,
  UnsupportedMediaTypeException,
  PayloadTooLargeException,
  BadRequestException,
} from '@nestjs/common';

import {
  Observable,
  defer,
  finalize,
} from 'rxjs';

import type { Request } from 'express';

import {
  STUDENT_IMPORT_CONFIG,
} from '../utils/student-import.constants';

// =====================================
// REQUEST RESOURCE LIMITS
// =====================================

export const STUDENT_IMPORT_REQUEST_LIMITS = {
  MAX_CONCURRENT_REQUESTS: 1,

  MAX_MULTIPART_OVERHEAD:
    256 * 1024,

  RETRY_AFTER_SECONDS: 5,
} as const;

// =====================================
// ACTIVE IMPORT REQUEST COUNTER
// =====================================

let activeImportRequests = 0;

// =====================================
// GET ACTIVE REQUEST COUNT
// =====================================

export function getActiveStudentImportRequests(): number {
  return activeImportRequests;
}

// =====================================
// CHECK IMPORT REQUEST AVAILABILITY
// =====================================

export function isStudentImportRequestAvailable(): boolean {
  return (
    activeImportRequests <
    STUDENT_IMPORT_REQUEST_LIMITS
      .MAX_CONCURRENT_REQUESTS
  );
}

// =====================================
// STUDENT IMPORT CONCURRENCY INTERCEPTOR
// =====================================

@Injectable()
export class StudentImportConcurrencyInterceptor
  implements NestInterceptor
{
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    const request = context
      .switchToHttp()
      .getRequest<Request>();

    // =====================================
    // VALIDATE REQUEST CONTENT TYPE
    // =====================================

    const contentType =
      request.headers['content-type'];

    if (
      typeof contentType !== 'string' ||
      !/^multipart\/form-data(?:\s*;|$)/i.test(
        contentType.trim(),
      )
    ) {
      throw new UnsupportedMediaTypeException(
        'Student import requires multipart/form-data',
      );
    }

    // =====================================
    // VALIDATE DECLARED REQUEST SIZE
    // =====================================

    const contentLength =
      request.headers['content-length'];

    const maximumRequestSize =
      STUDENT_IMPORT_CONFIG.MAX_FILE_SIZE +
      STUDENT_IMPORT_REQUEST_LIMITS
        .MAX_MULTIPART_OVERHEAD;

    if (contentLength !== undefined) {
      if (
        typeof contentLength !== 'string' ||
        !/^\d+$/.test(contentLength)
      ) {
        throw new BadRequestException(
          'Invalid upload content length',
        );
      }

      const requestSize =
        Number(contentLength);

      if (
        !Number.isSafeInteger(requestSize) ||
        requestSize <= 0
      ) {
        throw new BadRequestException(
          'Invalid upload request size',
        );
      }

      if (
        requestSize >
        maximumRequestSize
      ) {
        throw new PayloadTooLargeException(
          'Excel upload exceeds the maximum allowed request size',
        );
      }
    }

    // =====================================
    // ACQUIRE IMPORT REQUEST SLOT
    // =====================================

    return defer(() => {
      if (
        !isStudentImportRequestAvailable()
      ) {
        const response = context
          .switchToHttp()
          .getResponse();

        response.setHeader(
          'Retry-After',

          String(
            STUDENT_IMPORT_REQUEST_LIMITS
              .RETRY_AFTER_SECONDS,
          ),
        );

        throw new HttpException(
          {
            statusCode:
              HttpStatus.TOO_MANY_REQUESTS,

            code:
              'STUDENT_IMPORT_BUSY',

            message:
              'Another student import request is currently being processed. Please try again shortly.',
          },

          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      // =====================================
      // RESERVE REQUEST SLOT
      // =====================================

      activeImportRequests++;

      let released = false;

      // =====================================
      // RELEASE REQUEST SLOT
      // =====================================

      const releaseSlot = (): void => {
        if (released) {
          return;
        }

        released = true;

        activeImportRequests = Math.max(
          0,

          activeImportRequests - 1,
        );
      };

      // =====================================
      // CONTINUE REQUEST PROCESSING
      // =====================================

      try {
        return next.handle().pipe(
          finalize(() => {
            releaseSlot();
          }),
        );
      } catch (error) {
        releaseSlot();

        throw error;
      }
    });
  }
}