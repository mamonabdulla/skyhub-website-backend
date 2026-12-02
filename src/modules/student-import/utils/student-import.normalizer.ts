import {
  RawStudentImportValue,
} from './student-import.parser';

// =====================================
// CHECK EMPTY VALUE
// =====================================

export function isEmptyImportValue(
  value: RawStudentImportValue | undefined,
): boolean {
  return (
    value === null ||
    value === undefined ||
    (
      typeof value === 'string' &&
      value.trim() === ''
    )
  );
}

// =====================================
// NORMALIZE TEXT
// =====================================

export function normalizeImportText(
  value: RawStudentImportValue | undefined,
): string | null {
  if (isEmptyImportValue(value)) {
    return null;
  }

  if (typeof value === 'string') {
    return value.trim() || null;
  }

  if (
    typeof value === 'number' &&
    Number.isFinite(value)
  ) {
    return String(value);
  }

  return null;
}

// =====================================
// NORMALIZE PHONE
// =====================================

export function normalizeImportPhone(
  value: RawStudentImportValue | undefined,
): string | null {
  // Phone numbers must be stored as text.
  // Never guess missing leading zeros.

  if (typeof value !== 'string') {
    return null;
  }

  return (
    value
      .trim()
      .replace(/[\s()-]/g, '') || null
  );
}

// =====================================
// VALIDATE PHONE FORMAT
// =====================================

export function isValidImportPhone(
  value: string,
): boolean {
  return /^\+?[0-9]{7,15}$/.test(value);
}

// =====================================
// NORMALIZE EMAIL
// =====================================

export function normalizeImportEmail(
  value: RawStudentImportValue | undefined,
): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  return (
    value.trim().toLowerCase() || null
  );
}

// =====================================
// NORMALIZE ENUM / STATUS
// =====================================

export function normalizeImportEnum(
  value: RawStudentImportValue | undefined,
): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  return (
    value
      .trim()
      .toUpperCase() || null
  );
}

// =====================================
// NORMALIZE COURSE CODE
// =====================================

export function normalizeImportCourseCode(
  value: RawStudentImportValue | undefined,
): string | null {
  return normalizeImportText(value)
    ?.toUpperCase() ?? null;
}

// =====================================
// NORMALIZE BATCH CODE
// =====================================

export function normalizeImportBatchCode(
  value: RawStudentImportValue | undefined,
): string | null {
  // Batch codes retain their original case.

  return normalizeImportText(value);
}

// =====================================
// NORMALIZE STUDENT ACTIVE STATUS
// =====================================

export function normalizeImportActiveStatus(
  value: RawStudentImportValue | undefined,
): boolean | null {
  if (isEmptyImportValue(value)) {
    return true;
  }

  if (typeof value === 'boolean') {
    return value;
  }

  const normalized =
    normalizeImportEnum(value);

  if (normalized === 'ACTIVE') {
    return true;
  }

  if (normalized === 'INACTIVE') {
    return false;
  }

  return null;
}

// =====================================
// VALIDATE ISO DATE
// =====================================

export function isValidImportDate(
  value: string,
): boolean {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value.startsWith('0000-')
  ) {
    return false;
  }

  const parsed = new Date(
    `${value}T00:00:00.000Z`,
  );

  if (Number.isNaN(parsed.getTime())) {
    return false;
  }

  return (
    parsed.toISOString().slice(0, 10) ===
    value
  );
}

// =====================================
// NORMALIZE EXCEL DATE
// =====================================

export function normalizeImportDate(
  value: RawStudentImportValue | undefined,
): string | null {
  if (isEmptyImportValue(value)) {
    return null;
  }

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      return null;
    }

    const normalized =
      value.toISOString().slice(0, 10);

    return isValidImportDate(normalized)
      ? normalized
      : null;
  }

  if (typeof value === 'string') {
    const normalized = value.trim();

    return isValidImportDate(normalized)
      ? normalized
      : null;
  }

  // Reject ambiguous raw Excel serial numbers.
  // Properly formatted Excel date cells are
  // converted to Date objects by ExcelJS.

  return null;
}

// =====================================
// GET BANGLADESH LOCAL DATE
// =====================================

export function getImportToday(): string {
  const parts = new Intl.DateTimeFormat(
    'en-GB',
    {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    },
  ).formatToParts(new Date());

  const year = parts.find(
    (part) => part.type === 'year',
  )?.value;

  const month = parts.find(
    (part) => part.type === 'month',
  )?.value;

  const day = parts.find(
    (part) => part.type === 'day',
  )?.value;

  return `${year}-${month}-${day}`;
}

// =====================================
// NORMALIZE COURSE FEE
// DATABASE NUMERIC(12, 2)
// =====================================

export function normalizeImportAmount(
  value: RawStudentImportValue | undefined,
): string | null {
  if (isEmptyImportValue(value)) {
    return null;
  }

  if (
    typeof value !== 'string' &&
    typeof value !== 'number'
  ) {
    return null;
  }

  if (
    typeof value === 'number' &&
    !Number.isFinite(value)
  ) {
    return null;
  }

  let text = String(value).trim();

  // Accept properly formatted thousands
  // separators, such as 20,000.00.

  if (text.includes(',')) {
    if (
      !/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(
        text,
      )
    ) {
      return null;
    }

    text = text.replace(/,/g, '');
  }

  // Reject negative amounts, scientific
  // notation and excess decimal precision.

  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return null;
  }

  const [wholePart, decimalPart = ''] =
    text.split('.');

  const whole =
    wholePart.replace(/^0+(?=\d)/, '');

  // Numeric(12, 2) allows a maximum of
  // ten integer digits and two decimals.

  if (whole.length > 10) {
    return null;
  }

  const decimal =
    decimalPart.padEnd(2, '0');

  return `${whole}.${decimal}`;
}

// =====================================
// NORMALIZE PASSING YEAR
// =====================================

export function normalizeImportPassingYear(
  value: RawStudentImportValue | undefined,
): string | null {
  const normalized =
    normalizeImportText(value);

  if (!normalized) {
    return null;
  }

  if (!/^\d{4}$/.test(normalized)) {
    return null;
  }

  return normalized;
}

// =====================================
// CHECK MAXIMUM TEXT LENGTH
// =====================================

export function exceedsImportMaxLength(
  value: string | null | undefined,
  maxLength: number,
): boolean {
  if (
    value === null ||
    value === undefined
  ) {
    return false;
  }

  return Array.from(value).length >
    maxLength;
}

// =====================================
// CHECK ENUM MEMBERSHIP
// =====================================

export function isAllowedImportEnum<
  T extends string,
>(
  value: string | null,
  allowedValues: readonly T[],
): value is T {
  return (
    value !== null &&
    allowedValues.some(
      (allowedValue) =>
        allowedValue === value,
    )
  );
}

// =====================================
// CHECK WHETHER OPTIONAL DATA EXISTS
// =====================================

export function hasImportData(
  values: (
    RawStudentImportValue | undefined
  )[],
): boolean {
  return values.some(
    (value) =>
      !isEmptyImportValue(value),
  );
}