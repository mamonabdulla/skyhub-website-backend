import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import {
  ThrottlerGuard,
} from '@nestjs/throttler';

// =====================================
// STUDENT IMPORT RATE LIMITS
// =====================================

export const STUDENT_IMPORT_RATE_LIMITS = {
  PREVIEW: {
    limit: 5,

    ttl: 60_000,
  },

  CONFIRM: {
    limit: 2,

    ttl: 60_000,
  },

  HISTORY: {
    limit: 30,

    ttl: 60_000,
  },

  ERROR_REPORT: {
    limit: 10,

    ttl: 60_000,
  },

  TEMPLATE: {
    limit: 10,

    ttl: 60_000,
  },
} as const;

// =====================================
// AUTHENTICATED IMPORT USER
// =====================================

interface StudentImportAuthenticatedUser {
  id?: string;

  userId?: string;

  sub?: string;
}

// =====================================
// STUDENT IMPORT REQUEST
// =====================================

interface StudentImportRequest {
  user?: StudentImportAuthenticatedUser;
}

// =====================================
// STUDENT IMPORT THROTTLER GUARD
// =====================================

@Injectable()
export class StudentImportThrottlerGuard
  extends ThrottlerGuard
{
  // =====================================
  // TRACK REQUESTS BY AUTHENTICATED USER
  // =====================================

  protected async getTracker(
    request: Record<string, unknown>,
  ): Promise<string> {
    const authenticatedRequest =
      request as StudentImportRequest;

    const user =
      authenticatedRequest.user;

    // =====================================
    // REQUIRE AUTHENTICATED USER
    // =====================================

    if (
      !user ||
      typeof user !== 'object'
    ) {
      throw new UnauthorizedException(
        'Authentication is required for student import',
      );
    }

    // =====================================
    // RESOLVE AUTHENTICATED USER ID
    // =====================================

    const actorId =
      user.id ??
      user.userId ??
      user.sub;

    if (
      typeof actorId !== 'string' ||

      !actorId.trim() ||

      actorId.length > 128
    ) {
      throw new UnauthorizedException(
        'Unable to identify the authenticated import user',
      );
    }

    // =====================================
    // RETURN USER-SPECIFIC TRACKER
    // =====================================

    return `student-import:user:${actorId}`;
  }
}