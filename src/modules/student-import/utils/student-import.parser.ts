import { BadRequestException } from '@nestjs/common';

import { Workbook, Cell, ValueType } from 'exceljs';

import { createHash } from 'node:crypto';

import {
  STUDENT_IMPORT_CONFIG,
  STUDENT_IMPORT_HEADERS,
  STUDENT_IMPORT_ERROR_CODES,
  STUDENT_IMPORT_COLUMNS,
} from './student-import.constants';

import {
  StudentImportIssue,
} from '../interfaces/student-import.interface';

import {
  validateStudentImportZip,
} from './student-import-zip.validator';

// =====================================
// RAW EXCEL CELL VALUE
// =====================================

export type RawStudentImportValue =
  | string
  | number
  | boolean
  | Date
  | null;

// =====================================
// RAW EXCEL ROW
// =====================================

export interface RawStudentImportRow {
  rowNumber: number;

  values: Record<string, RawStudentImportValue>;

  errors: StudentImportIssue[];
}

// =====================================
// PARSED EXCEL WORKBOOK
// =====================================

export interface ParsedStudentImportWorkbook {
  fileName: string;

  fileHash: string;

  totalRows: number;

  rows: RawStudentImportRow[];
}

// =====================================
// VALIDATE EXCEL FILE
// =====================================

function validateExcelFile(
  buffer: Buffer,
  fileName: string,
): void {
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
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
// VALIDATE LOADED WORKBOOK STRUCTURE
// =====================================

function validateWorkbookStructure(
  workbook: Workbook,
): void {
  const allowedWorksheetNames =
    new Set<string>([
      STUDENT_IMPORT_CONFIG.STUDENT_SHEET_NAME,

      STUDENT_IMPORT_CONFIG.INSTRUCTION_SHEET_NAME,
    ]);

  const worksheets = workbook.worksheets;

  // =====================================
  // VALIDATE WORKSHEET COUNT
  // =====================================

  if (
    worksheets.length < 1 ||
    worksheets.length > 2
  ) {
    throw new BadRequestException(
      'Excel workbook contains an invalid number of worksheets',
    );
  }

  const worksheetNames =
    new Set<string>();

  // =====================================
  // VALIDATE EACH WORKSHEET
  // =====================================

  for (const worksheet of worksheets) {
    if (
      !allowedWorksheetNames.has(
        worksheet.name,
      )
    ) {
      throw new BadRequestException(
        'Excel workbook contains an unexpected worksheet',
      );
    }

    if (
      worksheetNames.has(
        worksheet.name,
      )
    ) {
      throw new BadRequestException(
        'Excel workbook contains duplicate worksheet names',
      );
    }

    worksheetNames.add(
      worksheet.name,
    );

    // =====================================
    // VALIDATE WORKSHEET SIZE
    // =====================================

    const maximumRowNumber =
      STUDENT_IMPORT_CONFIG.FIRST_DATA_ROW +
      STUDENT_IMPORT_CONFIG.MAX_ROWS -
      1;

    if (
      worksheet.rowCount >
      maximumRowNumber
    ) {
      throw new BadRequestException(
        'Excel worksheet exceeds the maximum allowed row count',
      );
    }

    if (
      worksheet.columnCount >
      STUDENT_IMPORT_HEADERS.length
    ) {
      throw new BadRequestException(
        'Excel worksheet contains unexpected columns',
      );
    }
  }

  // =====================================
  // VERIFY REQUIRED STUDENTS SHEET
  // =====================================

  if (
    !worksheetNames.has(
      STUDENT_IMPORT_CONFIG.STUDENT_SHEET_NAME,
    )
  ) {
    throw new BadRequestException(
      'Students worksheet was not found',
    );
  }
}

// =====================================
// NORMALIZE HEADER
// =====================================

function normalizeHeader(
  value: string,
): string {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

// =====================================
// CHECK EMPTY VALUE
// =====================================

function isEmptyValue(
  value: RawStudentImportValue,
): boolean {
  return (
    value === null ||
    (typeof value === 'string' &&
      value.trim() === '')
  );
}

// =====================================
// READ INDIVIDUAL EXCEL CELL
// =====================================

function readCell(
  cell: Cell,
  field: string,
  rowNumber: number,
  errors: StudentImportIssue[],
): RawStudentImportValue {
  const value = cell.value;

  // =====================================
  // REJECT EXCEL FORMULAS
  // =====================================

  if (
    cell.type === ValueType.Formula ||
    (
      value !== null &&
      typeof value === 'object' &&
      (
        'formula' in value ||
        'sharedFormula' in value
      )
    )
  ) {
    errors.push({
      rowNumber,
      field,

      code:
        STUDENT_IMPORT_ERROR_CODES
          .UNSUPPORTED_FORMULA,

      message:
        'Excel formulas are not allowed. Use plain values.',
    });

    return null;
  }

  // =====================================
  // REJECT MERGED STUDENT DATA CELLS
  // =====================================

  if (cell.isMerged) {
    errors.push({
      rowNumber,
      field,

      code:
        STUDENT_IMPORT_ERROR_CODES
          .INVALID_VALUE,

      message:
        'Merged cells are not allowed in student data rows.',
    });

    return null;
  }

  // =====================================
  // HANDLE EMPTY CELL
  // =====================================

  if (
    value === null ||
    value === undefined
  ) {
    return null;
  }

  // =====================================
  // HANDLE TEXT VALUE
  // =====================================

  if (typeof value === 'string') {
    return value.trim() || null;
  }

  // =====================================
  // HANDLE NUMERIC VALUE
  // =====================================

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      errors.push({
        rowNumber,
        field,

        code:
          STUDENT_IMPORT_ERROR_CODES
            .INVALID_VALUE,

        message:
          'Invalid numeric value',
      });

      return null;
    }

    return value;
  }

  // =====================================
  // HANDLE BOOLEAN VALUE
  // =====================================

  if (typeof value === 'boolean') {
    return value;
  }

  // =====================================
  // HANDLE DATE VALUE
  // =====================================

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      errors.push({
        rowNumber,
        field,

        code:
          STUDENT_IMPORT_ERROR_CODES
            .INVALID_DATE,

        message:
          'Invalid Excel date',
      });

      return null;
    }

    return value;
  }

  // =====================================
  // HANDLE RICH TEXT VALUE
  // =====================================

  if (
    typeof value === 'object' &&
    'richText' in value &&
    Array.isArray(value.richText)
  ) {
    return (
      value.richText
        .map((part) => part.text)
        .join('')
        .trim() || null
    );
  }

    // =====================================
  // HANDLE EMAIL HYPERLINK VALUE
  // =====================================

  if (
    field === STUDENT_IMPORT_COLUMNS.EMAIL &&
    typeof value === 'object' &&
    'hyperlink' in value &&
    'text' in value &&
    typeof value.text === 'string'
  ) {
    return value.text.trim() || null;
  }

  // =====================================
  // REJECT UNSUPPORTED CELL TYPES
  // =====================================

  errors.push({
    rowNumber,
    field,

    code:
      STUDENT_IMPORT_ERROR_CODES
        .INVALID_VALUE,

    message:
      'Unsupported Excel cell value. Use plain text, numbers or dates.',
  });

  return null;
}

// =====================================
// VALIDATE EXCEL HEADERS
// =====================================

function buildHeaderMap(
  workbook: Workbook,
): Map<string, number> {
  const worksheet = workbook.getWorksheet(
    STUDENT_IMPORT_CONFIG.STUDENT_SHEET_NAME,
  );

  if (!worksheet) {
    throw new BadRequestException(
      'Students worksheet was not found',
    );
  }

  const headerRow = worksheet.getRow(
    STUDENT_IMPORT_CONFIG.HEADER_ROW,
  );

  const expectedHeaders = new Map(
    STUDENT_IMPORT_HEADERS.map(
      (header) => [
        normalizeHeader(header),
        header,
      ],
    ),
  );

  const headerMap =
    new Map<string, number>();

  headerRow.eachCell(
    { includeEmpty: false },

    (cell, columnNumber) => {
      // =====================================
      // REJECT MERGED HEADERS
      // =====================================

      if (cell.isMerged) {
        throw new BadRequestException(
          `Merged Excel header at column ${columnNumber} is not allowed`,
        );
      }

      // =====================================
      // VALIDATE HEADER VALUE
      // =====================================

      if (typeof cell.value !== 'string') {
        throw new BadRequestException(
          `Invalid header at column ${columnNumber}`,
        );
      }

      const normalized = normalizeHeader(
        cell.value,
      );

      const expectedHeader =
        expectedHeaders.get(normalized);

      // =====================================
      // REJECT UNKNOWN HEADERS
      // =====================================

      if (!expectedHeader) {
        throw new BadRequestException(
          `Unknown Excel header at column ${columnNumber}`,
        );
      }

      // =====================================
      // REJECT DUPLICATE HEADERS
      // =====================================

      if (headerMap.has(expectedHeader)) {
        throw new BadRequestException(
          `Duplicate Excel header: ${expectedHeader}`,
        );
      }

      headerMap.set(
        expectedHeader,

        columnNumber,
      );
    },
  );

  // =====================================
  // CHECK MISSING HEADERS
  // =====================================

  const missingHeaders =
    STUDENT_IMPORT_HEADERS.filter(
      (header) =>
        !headerMap.has(header),
    );

  if (missingHeaders.length > 0) {
    throw new BadRequestException({
      message:
        'Excel template columns are missing',

      missingHeaders,
    });
  }

  return headerMap;
}

// =====================================
// PARSE STUDENT EXCEL FILE
// =====================================

export async function parseStudentImportExcel(
  buffer: Buffer,
  fileName: string,
): Promise<ParsedStudentImportWorkbook> {
  // =====================================
  // STEP 1: BASIC FILE VALIDATION
  // =====================================

  validateExcelFile(
    buffer,

    fileName,
  );

  // =====================================
  // STEP 2: CREATE STABLE FILE BUFFER
  // =====================================

  const validatedBuffer =
    Buffer.from(buffer);

  // =====================================
  // STEP 3: ZIP & XML SECURITY VALIDATION
  // MUST COMPLETE BEFORE EXCELJS LOAD
  // =====================================

  const archiveValidation =
    await validateStudentImportZip(
      validatedBuffer,
    );

  // =====================================
  // STEP 4: GENERATE FILE HASH
  // =====================================

  const fileHash = createHash('sha256')
    .update(validatedBuffer)
    .digest('hex');

  // =====================================
  // STEP 5: LOAD VALIDATED WORKBOOK
  // =====================================

  const workbook = new Workbook();

  try {
    await workbook.xlsx.load(
      new Uint8Array(validatedBuffer).buffer,
    );
  } catch {
    throw new BadRequestException(
      'Unable to read the Excel file. Please use the official import template.',
    );
  }

  // =====================================
  // STEP 6: VERIFY LOADED WORKBOOK
  // =====================================

  validateWorkbookStructure(workbook);

  // =====================================
  // VERIFY WORKSHEET COUNT AFTER LOAD
  // =====================================

  if (
    workbook.worksheets.length !==
    archiveValidation.worksheetEntries
  ) {
    throw new BadRequestException(
      'Loaded workbook does not match the validated archive structure',
    );
  }

  // =====================================
  // STEP 7: GET STUDENTS WORKSHEET
  // =====================================

  const worksheet = workbook.getWorksheet(
    STUDENT_IMPORT_CONFIG.STUDENT_SHEET_NAME,
  );

  if (!worksheet) {
    throw new BadRequestException(
      'Students worksheet was not found',
    );
  }

  // =====================================
  // STEP 8: VALIDATE WORKSHEET SIZE
  // =====================================

  const maximumRowNumber =
    STUDENT_IMPORT_CONFIG.FIRST_DATA_ROW +
    STUDENT_IMPORT_CONFIG.MAX_ROWS -
    1;

  if (
    worksheet.rowCount >
    maximumRowNumber
  ) {
    throw new BadRequestException(
      `Maximum ${STUDENT_IMPORT_CONFIG.MAX_ROWS} student rows are allowed`,
    );
  }

  if (
    worksheet.columnCount >
    STUDENT_IMPORT_HEADERS.length
  ) {
    throw new BadRequestException(
      'Excel contains unexpected columns',
    );
  }

  // =====================================
  // STEP 9: VALIDATE HEADER MAPPING
  // =====================================

  const headerMap =
    buildHeaderMap(workbook);

  const rows: RawStudentImportRow[] = [];

  // =====================================
  // STEP 10: READ STUDENT DATA ROWS
  // =====================================

  for (
    let rowNumber =
      STUDENT_IMPORT_CONFIG.FIRST_DATA_ROW;

    rowNumber <= worksheet.rowCount;

    rowNumber++
  ) {
    const row = worksheet.getRow(
      rowNumber,
    );

    const errors: StudentImportIssue[] = [];

    const values: Record<
      string,
      RawStudentImportValue
    > = {};

    for (
      const header of STUDENT_IMPORT_HEADERS
    ) {
      const columnNumber =
        headerMap.get(header);

      if (columnNumber === undefined) {
        throw new BadRequestException(
          'Excel header mapping failed',
        );
      }

      const cell = row.getCell(
        columnNumber,
      );

      values[header] = readCell(
        cell,

        header,

        rowNumber,

        errors,
      );
    }

    // Ignore completely empty rows,
    // but retain rows containing invalid cells.

    const hasData = Object.values(
      values,
    ).some(
      (value) =>
        !isEmptyValue(value),
    );

    if (
      !hasData &&
      errors.length === 0
    ) {
      continue;
    }

    rows.push({
      rowNumber,

      values,

      errors,
    });

    if (
      rows.length >
      STUDENT_IMPORT_CONFIG.MAX_ROWS
    ) {
      throw new BadRequestException(
        'Maximum student import limit exceeded',
      );
    }
  }

  // =====================================
  // STEP 11: EMPTY WORKBOOK VALIDATION
  // =====================================

  if (rows.length === 0) {
    throw new BadRequestException(
      'No student information was found in the Excel file',
    );
  }

  // =====================================
  // STEP 12: RETURN PARSED WORKBOOK
  // =====================================

  return {
    fileName,

    fileHash,

    totalRows: rows.length,

    rows,
  };
}