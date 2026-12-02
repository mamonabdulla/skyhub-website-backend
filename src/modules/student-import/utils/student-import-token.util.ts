import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';

import {
  createHmac,
  timingSafeEqual,
  randomUUID,
} from 'node:crypto';

import {
  STUDENT_IMPORT_CONFIG,
} from './student-import.constants';

// =====================================
// PREVIEW TOKEN PAYLOAD
// =====================================

export interface StudentImportTokenPayload {
  version: string;

  purpose: 'STUDENT_IMPORT_PREVIEW';

  previewId: string;

  actorId: string;

  fileHash: string;

  validationHash: string;

  issuedAt: number;

  expiresAt: number;
}

// =====================================
// GENERATED PREVIEW TOKEN
// =====================================

export interface GeneratedStudentImportToken {
  token: string;

  previewId: string;

  generatedAt: string;

  expiresAt: string;
}

// =====================================
// TOKEN PURPOSE
// =====================================

const TOKEN_PURPOSE =
  'STUDENT_IMPORT_PREVIEW' as const;

// =====================================
// VALIDATE SIGNING SECRET
// =====================================

function assertSigningSecret(
  secret: string,
): void {
  if (
    typeof secret !== 'string' ||
    Buffer.byteLength(secret, 'utf8') < 32
  ) {
    throw new Error(
      'Student import signing secret must contain at least 32 bytes',
    );
  }
}

// =====================================
// VALIDATE SHA-256 HASH
// =====================================

function isValidHash(
  value: unknown,
): value is string {
  return (
    typeof value === 'string' &&
    /^[a-f0-9]{64}$/.test(value)
  );
}

// =====================================
// GENERATE TOKEN SIGNATURE
// =====================================

function signPayload(
  encodedPayload: string,
  secret: string,
): Buffer {
  return createHmac('sha256', secret)
    .update(
      `student-import-preview:${encodedPayload}`,
    )
    .digest();
}

// =====================================
// GENERATE PREVIEW TOKEN
// =====================================

export function generateStudentImportToken(
  actorId: string,
  fileHash: string,
  validationHash: string,
  secret: string,
): GeneratedStudentImportToken {
  assertSigningSecret(secret);

  if (!actorId?.trim()) {
    throw new Error(
      'Actor ID is required',
    );
  }

  if (
    !isValidHash(fileHash) ||
    !isValidHash(validationHash)
  ) {
    throw new Error(
      'Invalid student import hash',
    );
  }

  const issuedAt = Date.now();

  const expiresAt =
    issuedAt +
    STUDENT_IMPORT_CONFIG
      .PREVIEW_EXPIRY_MINUTES *
      60 *
      1000;

  const previewId = randomUUID();

  const payload: StudentImportTokenPayload = {
    version:
      STUDENT_IMPORT_CONFIG.TEMPLATE_VERSION,

    purpose: TOKEN_PURPOSE,

    previewId,

    actorId,

    fileHash,

    validationHash,

    issuedAt,

    expiresAt,
  };

  // =====================================
  // ENCODE PAYLOAD
  // =====================================

  const encodedPayload = Buffer.from(
    JSON.stringify(payload),
    'utf8',
  ).toString('base64url');

  // =====================================
  // SIGN PAYLOAD
  // =====================================

  const signature = signPayload(
    encodedPayload,
    secret,
  ).toString('base64url');

  const token =
    `${encodedPayload}.${signature}`;

  return {
    token,

    previewId,

    generatedAt:
      new Date(issuedAt).toISOString(),

    expiresAt:
      new Date(expiresAt).toISOString(),
  };
}

// =====================================
// VALIDATE TOKEN PAYLOAD STRUCTURE
// =====================================

function isValidTokenPayload(
  value: unknown,
): value is StudentImportTokenPayload {
  if (
    value === null ||
    typeof value !== 'object'
  ) {
    return false;
  }

  const payload =
    value as Partial<StudentImportTokenPayload>;

  return (
    payload.version ===
      STUDENT_IMPORT_CONFIG.TEMPLATE_VERSION &&

    payload.purpose === TOKEN_PURPOSE &&

    typeof payload.previewId === 'string' &&

    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      payload.previewId,
    ) &&

    typeof payload.actorId === 'string' &&

    payload.actorId.trim().length > 0 &&

    isValidHash(payload.fileHash) &&

    isValidHash(payload.validationHash) &&

    typeof payload.issuedAt === 'number' &&

    Number.isSafeInteger(payload.issuedAt) &&

    typeof payload.expiresAt === 'number' &&

    Number.isSafeInteger(payload.expiresAt) &&

    payload.issuedAt > 0 &&

    payload.expiresAt > payload.issuedAt
  );
}

// =====================================
// VERIFY PREVIEW TOKEN
// =====================================

export function verifyStudentImportToken(
  token: string,
  actorId: string,
  fileHash: string,
  secret: string,
): StudentImportTokenPayload {
  assertSigningSecret(secret);

  // =====================================
  // BASIC TOKEN VALIDATION
  // =====================================

  if (
    typeof token !== 'string' ||
    token.length === 0 ||
    token.length > 4096
  ) {
    throw new BadRequestException(
      'Invalid import preview token',
    );
  }

  const parts = token.split('.');

  if (parts.length !== 2) {
    throw new BadRequestException(
      'Invalid import preview token format',
    );
  }

  const [
    encodedPayload,
    encodedSignature,
  ] = parts;

  if (
    !/^[A-Za-z0-9_-]+$/.test(
      encodedPayload,
    ) ||
    !/^[A-Za-z0-9_-]{43}$/.test(
      encodedSignature,
    )
  ) {
    throw new BadRequestException(
      'Invalid import preview token format',
    );
  }

  // =====================================
  // VERIFY TOKEN SIGNATURE
  // =====================================

  const expectedSignature = signPayload(
    encodedPayload,
    secret,
  );

  const receivedSignature = Buffer.from(
    encodedSignature,
    'base64url',
  );

  if (
    receivedSignature.length !==
      expectedSignature.length ||

    !timingSafeEqual(
      receivedSignature,
      expectedSignature,
    )
  ) {
    throw new BadRequestException(
      'Invalid or modified import preview token',
    );
  }

  // =====================================
  // DECODE TOKEN PAYLOAD
  // =====================================

  let decodedPayload: unknown;

  try {
    decodedPayload = JSON.parse(
      Buffer.from(
        encodedPayload,
        'base64url',
      ).toString('utf8'),
    );
  } catch {
    throw new BadRequestException(
      'Unable to read import preview token',
    );
  }

  if (
    !isValidTokenPayload(decodedPayload)
  ) {
    throw new BadRequestException(
      'Invalid import preview token payload',
    );
  }

  const payload = decodedPayload;

  // =====================================
  // VERIFY TOKEN EXPIRATION
  // =====================================

  const now = Date.now();

  const maximumLifetime =
    STUDENT_IMPORT_CONFIG
      .PREVIEW_EXPIRY_MINUTES *
      60 *
      1000;

  if (
    payload.expiresAt -
      payload.issuedAt >
        maximumLifetime ||

    payload.issuedAt > now + 30_000
  ) {
    throw new BadRequestException(
      'Invalid import preview token lifetime',
    );
  }

  if (payload.expiresAt <= now) {
    throw new BadRequestException(
      'Import preview has expired. Please upload the Excel file again.',
    );
  }

  // =====================================
  // VERIFY IMPORTING ADMIN
  // =====================================

  if (payload.actorId !== actorId) {
    throw new ForbiddenException(
      'This import preview belongs to another user',
    );
  }

  // =====================================
  // VERIFY ORIGINAL EXCEL FILE
  // =====================================

  if (
    !isValidHash(fileHash) ||
    payload.fileHash !== fileHash
  ) {
    throw new BadRequestException(
      'Excel file has changed after preview. Please generate a new preview.',
    );
  }

  return payload;
}

// =====================================
// VERIFY LATEST VALIDATION RESULT
// =====================================

export function assertStudentImportValidationHash(
  payload: StudentImportTokenPayload,
  currentValidationHash: string,
): void {
  if (
    !isValidHash(currentValidationHash) ||

    payload.validationHash !==
      currentValidationHash
  ) {
    throw new BadRequestException(
      'Import validation results have changed. Please generate a new preview before confirming.',
    );
  }
}