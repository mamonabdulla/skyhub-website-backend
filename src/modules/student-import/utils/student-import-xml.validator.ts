import {
  BadRequestException,
} from '@nestjs/common';

import { SaxesParser } from 'saxes';

import { TextDecoder } from 'node:util';

import {
  STUDENT_IMPORT_CONFIG,
  STUDENT_IMPORT_HEADERS,
} from './student-import.constants';

// =====================================
// XML RESOURCE LIMITS
// =====================================

export const STUDENT_IMPORT_XML_LIMITS = {
  MAX_XML_SIZE: 20 * 1024 * 1024,

  MAX_WORKSHEETS: 2,

  MAX_DEPTH: 64,

  MAX_ELEMENTS: 500_000,

  MAX_ATTRIBUTES_PER_ELEMENT: 50,

  MAX_ATTRIBUTE_LENGTH: 32_768,

  MAX_TEXT_LENGTH: 32_767,

  MAX_SHARED_STRINGS: 65_000,

  MAX_STYLES: 5_000,

  MAX_MERGED_RANGES: 100,

  MAX_VALIDATION_RANGES: 100,

  MAX_ROW_NUMBER:
    STUDENT_IMPORT_CONFIG.MAX_ROWS +
    STUDENT_IMPORT_CONFIG.HEADER_ROW,

  MAX_COLUMN_NUMBER:
    STUDENT_IMPORT_HEADERS.length,

  MAX_WORKSHEET_CELLS:
    (
      STUDENT_IMPORT_CONFIG.MAX_ROWS +
      STUDENT_IMPORT_CONFIG.HEADER_ROW
    ) *
    STUDENT_IMPORT_HEADERS.length,
} as const;

// =====================================
// XML VALIDATION RESULT
// =====================================

export interface StudentImportXmlValidationResult {
  fileName: string;

  elements: number;

  rows: number;

  cells: number;

  sharedStrings: number;

  worksheets: number;
}

// =====================================
// THROW SAFE VALIDATION ERROR
// =====================================

function rejectXml(
  message: string,
): never {
  throw new BadRequestException(message);
}

// =====================================
// GET XML LOCAL NAME
// =====================================

function getLocalName(
  name: string,
): string {
  const index =
    name.lastIndexOf(':');

  return index === -1
    ? name
    : name.slice(index + 1);
}

// =====================================
// VALIDATE POSITIVE INTEGER
// =====================================

function parsePositiveInteger(
  value: string,
): number {
  if (!/^[1-9]\d*$/.test(value)) {
    return rejectXml(
      'Excel XML contains an invalid numeric reference',
    );
  }

  const number = Number(value);

  if (!Number.isSafeInteger(number)) {
    return rejectXml(
      'Excel XML numeric reference exceeds the allowed limit',
    );
  }

  return number;
}

// =====================================
// CONVERT EXCEL COLUMN TO NUMBER
// A = 1, B = 2, AA = 27
// =====================================

function columnToNumber(
  column: string,
): number {
  let result = 0;

  for (const character of column) {
    result =
      result * 26 +
      character.charCodeAt(0) -
      64;
  }

  return result;
}

// =====================================
// VALIDATE CELL REFERENCE
// =====================================

function validateCellReference(
  reference: string,
): {
  row: number;
  column: number;
} {
  const match =
    /^\$?([A-Z]{1,3})\$?([1-9]\d{0,6})$/.exec(
      reference,
    );

  if (!match) {
    return rejectXml(
      'Excel contains an invalid cell reference',
    );
  }

  const column =
    columnToNumber(match[1]);

  const row =
    parsePositiveInteger(match[2]);

  if (
    column >
    STUDENT_IMPORT_XML_LIMITS
      .MAX_COLUMN_NUMBER
  ) {
    return rejectXml(
      'Excel contains a column outside the allowed template range',
    );
  }

  if (
    row >
    STUDENT_IMPORT_XML_LIMITS
      .MAX_ROW_NUMBER
  ) {
    return rejectXml(
      'Excel contains a row outside the allowed import range',
    );
  }

  return {
    row,
    column,
  };
}

// =====================================
// VALIDATE CELL RANGE
// =====================================

function validateCellRange(
  range: string,
): void {
  const references =
    range.split(':');

  if (
    references.length < 1 ||
    references.length > 2
  ) {
    rejectXml(
      'Excel contains an invalid worksheet range',
    );
  }

  const first =
    validateCellReference(
      references[0],
    );

  if (references.length === 2) {
    const last =
      validateCellReference(
        references[1],
      );

    if (
      last.row < first.row ||
      last.column < first.column
    ) {
      rejectXml(
        'Excel contains an invalid worksheet range order',
      );
    }
  }
}

// =====================================
// VALIDATE MULTIPLE CELL RANGES
// =====================================

function validateMultipleRanges(
  value: string,
): void {
  const ranges = value
    .trim()
    .split(/\s+/);

  if (
    ranges.length >
    STUDENT_IMPORT_XML_LIMITS
      .MAX_VALIDATION_RANGES
  ) {
    rejectXml(
      'Excel contains too many worksheet ranges',
    );
  }

  for (const range of ranges) {
    validateCellRange(range);
  }
}

// =====================================
// VALIDATE XML FILE
// =====================================

export function validateStudentImportXml(
  fileName: string,
  buffer: Buffer,
): StudentImportXmlValidationResult {
  // =====================================
  // VALIDATE XML BUFFER
  // =====================================

  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0
  ) {
    rejectXml(
      'Excel contains an empty XML component',
    );
  }

  if (
    buffer.length >
    STUDENT_IMPORT_XML_LIMITS
      .MAX_XML_SIZE
  ) {
    rejectXml(
      'Excel XML component exceeds the allowed size',
    );
  }

  // =====================================
  // DETECT XML COMPONENT TYPE
  // =====================================

  const isWorksheet =
    /^xl\/worksheets\/[^/]+\.xml$/i.test(
      fileName,
    );

  const isWorkbook =
    fileName.toLowerCase() ===
    'xl/workbook.xml';

  const isSharedStrings =
    fileName.toLowerCase() ===
    'xl/sharedstrings.xml';

  const isStyles =
    fileName.toLowerCase() ===
    'xl/styles.xml';

  // =====================================
  // DECODE STRICT UTF-8
  // =====================================

  let xml: string;

  try {
    xml = new TextDecoder(
      'utf-8',
      {
        fatal: true,
      },
    ).decode(buffer);
  } catch {
    return rejectXml(
      'Excel XML contains unsupported text encoding',
    );
  }

  // =====================================
  // REJECT DTD / ENTITY DECLARATIONS
  // =====================================

  if (
    /<!DOCTYPE\b/i.test(xml) ||
    /<!ENTITY\b/i.test(xml)
  ) {
    rejectXml(
      'DTD and custom XML entity declarations are not allowed',
    );
  }

  // =====================================
  // RESOURCE COUNTERS
  // =====================================

  let depth = 0;

  let elements = 0;

  let rows = 0;

  let cells = 0;

  let worksheets = 0;

  let sharedStrings = 0;

  let styles = 0;

  let mergedRanges = 0;

  let validationRanges = 0;

  let currentRow = 0;

  let previousRow = 0;

  let previousColumn = 0;

  let rootName: string | null = null;

  const elementTextLengths: number[] = [];

  const worksheetNames =
    new Set<string>();

  // =====================================
  // CREATE XML PARSER
  // =====================================

  const parser = new SaxesParser({
    xmlns: false,
  });

  // =====================================
  // XML PARSER ERROR
  // =====================================

  parser.on('error', () => {
    rejectXml(
      'Excel contains malformed XML content',
    );
  });

  // =====================================
  // XML DECLARATION VALIDATION
  // =====================================

  parser.on('xmldecl', (declaration) => {
    if (
      declaration.encoding &&
      declaration.encoding.toLowerCase() !==
        'utf-8'
    ) {
      rejectXml(
        'Only UTF-8 Excel XML components are supported',
      );
    }
  });

  // =====================================
  // REJECT DOCTYPE
  // =====================================

  parser.on('doctype', () => {
    rejectXml(
      'XML document type declarations are not allowed',
    );
  });

  // =====================================
  // OPEN XML ELEMENT
  // =====================================

  parser.on('opentag', (tag) => {
    depth++;

    elements++;

    elementTextLengths.push(0);

    const name =
      getLocalName(tag.name);

    const attributes =
      tag.attributes;

    if (rootName === null) {
      rootName = name;
    }

    // =====================================
    // MAXIMUM XML DEPTH
    // =====================================

    if (
      depth >
      STUDENT_IMPORT_XML_LIMITS.MAX_DEPTH
    ) {
      rejectXml(
        'Excel XML nesting exceeds the allowed depth',
      );
    }

    // =====================================
    // MAXIMUM XML ELEMENT COUNT
    // =====================================

    if (
      elements >
      STUDENT_IMPORT_XML_LIMITS.MAX_ELEMENTS
    ) {
      rejectXml(
        'Excel XML contains too many elements',
      );
    }

    // =====================================
    // XML ATTRIBUTE LIMITS
    // =====================================

    const attributeValues =
      Object.values(attributes);

    if (
      attributeValues.length >
      STUDENT_IMPORT_XML_LIMITS
        .MAX_ATTRIBUTES_PER_ELEMENT
    ) {
      rejectXml(
        'Excel XML contains too many element attributes',
      );
    }

    for (
      const value of attributeValues
    ) {
      if (
        value.length >
        STUDENT_IMPORT_XML_LIMITS
          .MAX_ATTRIBUTE_LENGTH
      ) {
        rejectXml(
          'Excel XML attribute exceeds the allowed length',
        );
      }
    }

    // =====================================
    // WORKBOOK SHEET VALIDATION
    // =====================================

    if (
      isWorkbook &&
      name === 'sheet'
    ) {
      worksheets++;

      if (
        worksheets >
        STUDENT_IMPORT_XML_LIMITS
          .MAX_WORKSHEETS
      ) {
        rejectXml(
          'Excel workbook contains too many worksheets',
        );
      }

      const sheetName =
        attributes.name;

      if (
        sheetName !==
          STUDENT_IMPORT_CONFIG
            .STUDENT_SHEET_NAME &&
        sheetName !==
          STUDENT_IMPORT_CONFIG
            .INSTRUCTION_SHEET_NAME
      ) {
        rejectXml(
          'Excel contains an unexpected worksheet',
        );
      }

      if (
        worksheetNames.has(sheetName)
      ) {
        rejectXml(
          'Excel contains duplicate worksheet names',
        );
      }

      worksheetNames.add(sheetName);
    }

    // =====================================
    // SHARED STRING LIMIT
    // =====================================

    if (
      isSharedStrings &&
      name === 'si'
    ) {
      sharedStrings++;

      if (
        sharedStrings >
        STUDENT_IMPORT_XML_LIMITS
          .MAX_SHARED_STRINGS
      ) {
        rejectXml(
          'Excel contains too many shared strings',
        );
      }
    }

    // =====================================
    // STYLE LIMIT
    // =====================================

    if (
      isStyles &&
      [
        'xf',
        'font',
        'fill',
        'border',
        'numFmt',
        'dxf',
      ].includes(name)
    ) {
      styles++;

      if (
        styles >
        STUDENT_IMPORT_XML_LIMITS
          .MAX_STYLES
      ) {
        rejectXml(
          'Excel contains too many styles',
        );
      }
    }

    // =====================================
    // WORKSHEET SPECIFIC VALIDATION
    // =====================================

    if (!isWorksheet) {
      return;
    }

    // =====================================
    // WORKSHEET DIMENSION
    // =====================================

    if (name === 'dimension') {
      if (!attributes.ref) {
        rejectXml(
          'Excel contains an invalid worksheet dimension',
        );
      }

      validateCellRange(
        attributes.ref,
      );
    }

    // =====================================
    // COLUMN DEFINITIONS
    // =====================================

    if (name === 'col') {
      if (
        !attributes.min ||
        !attributes.max
      ) {
        rejectXml(
          'Excel contains an invalid column definition',
        );
      }

      const minimum =
        parsePositiveInteger(
          attributes.min,
        );

      const maximum =
        parsePositiveInteger(
          attributes.max,
        );

      if (
        minimum > maximum ||
        maximum >
          STUDENT_IMPORT_XML_LIMITS
            .MAX_COLUMN_NUMBER
      ) {
        rejectXml(
          'Excel column definition exceeds the allowed template range',
        );
      }
    }

    // =====================================
    // WORKSHEET ROW VALIDATION
    // =====================================

    if (name === 'row') {
      rows++;

      if (
        currentRow !== 0 ||
        !attributes.r
      ) {
        rejectXml(
          'Excel contains an invalid row definition',
        );
      }

      currentRow =
        parsePositiveInteger(
          attributes.r,
        );

      if (
        currentRow <= previousRow ||
        currentRow >
          STUDENT_IMPORT_XML_LIMITS
            .MAX_ROW_NUMBER ||

        rows >
          STUDENT_IMPORT_XML_LIMITS
            .MAX_ROW_NUMBER
      ) {
        rejectXml(
          'Excel contains invalid or excessive worksheet rows',
        );
      }

      previousRow = currentRow;

      previousColumn = 0;
    }

    // =====================================
    // WORKSHEET CELL VALIDATION
    // =====================================

    if (name === 'c') {
      cells++;

      if (
        cells >
        STUDENT_IMPORT_XML_LIMITS
          .MAX_WORKSHEET_CELLS
      ) {
        rejectXml(
          'Excel contains too many worksheet cells',
        );
      }

      if (
        currentRow === 0 ||
        !attributes.r
      ) {
        rejectXml(
          'Excel contains an invalid worksheet cell',
        );
      }

      const reference =
        validateCellReference(
          attributes.r,
        );

      if (
        reference.row !== currentRow
      ) {
        rejectXml(
          'Excel cell reference does not match its worksheet row',
        );
      }

      if (
        reference.column <=
        previousColumn
      ) {
        rejectXml(
          'Excel contains duplicate or unordered worksheet cells',
        );
      }

      previousColumn =
        reference.column;
    }

    // =====================================
    // MERGED CELL RANGE
    // =====================================

    if (name === 'mergeCell') {
      mergedRanges++;

      if (
        mergedRanges >
        STUDENT_IMPORT_XML_LIMITS
          .MAX_MERGED_RANGES
      ) {
        rejectXml(
          'Excel contains too many merged ranges',
        );
      }

      if (!attributes.ref) {
        rejectXml(
          'Excel contains an invalid merged cell range',
        );
      }

      validateCellRange(
        attributes.ref,
      );
    }

    // =====================================
    // DATA VALIDATION / FORMATTING RANGES
    // =====================================

    if (
      name === 'dataValidation' ||
      name === 'conditionalFormatting'
    ) {
      validationRanges++;

      if (
        validationRanges >
        STUDENT_IMPORT_XML_LIMITS
          .MAX_VALIDATION_RANGES
      ) {
        rejectXml(
          'Excel contains too many validation or formatting rules',
        );
      }

      if (attributes.sqref) {
        validateMultipleRanges(
          attributes.sqref,
        );
      }
    }

    // =====================================
    // OTHER WORKSHEET REFERENCES
    // =====================================

    if (
      name === 'autoFilter' ||
      name === 'hyperlink' ||
      name === 'f'
    ) {
      if (attributes.ref) {
        validateCellRange(
          attributes.ref,
        );
      }
    }
  });

  // =====================================
  // VALIDATE XML TEXT LENGTH
  // =====================================

  const validateText = (
    value: string,
  ): void => {
    if (
      value.length >
      STUDENT_IMPORT_XML_LIMITS
        .MAX_TEXT_LENGTH
    ) {
      rejectXml(
        'Excel XML contains an excessively long text value',
      );
    }

    if (
      elementTextLengths.length > 0
    ) {
      const index =
        elementTextLengths.length - 1;

      elementTextLengths[index] +=
        value.length;

      if (
        elementTextLengths[index] >
        STUDENT_IMPORT_XML_LIMITS
          .MAX_TEXT_LENGTH
      ) {
        rejectXml(
          'Excel XML text exceeds the allowed element length',
        );
      }
    }
  };

  parser.on(
    'text',
    validateText,
  );

  parser.on(
    'cdata',
    validateText,
  );

  // =====================================
  // CLOSE XML ELEMENT
  // =====================================

  parser.on('closetag', (tag) => {
    const name =
      getLocalName(tag.name);

    if (
      isWorksheet &&
      name === 'row'
    ) {
      currentRow = 0;

      previousColumn = 0;
    }

    elementTextLengths.pop();

    depth--;
  });

  // =====================================
  // EXECUTE XML VALIDATION
  // =====================================

  try {
    parser.write(xml).close();
  } catch (error) {
    if (
      error instanceof
      BadRequestException
    ) {
      throw error;
    }

    rejectXml(
      'Unable to validate Excel XML content',
    );
  }

  // =====================================
  // VALIDATE XML ROOT ELEMENT
  // =====================================

  if (
    isWorksheet &&
    rootName !== 'worksheet'
  ) {
    rejectXml(
      'Invalid Excel worksheet XML structure',
    );
  }

  if (
    isWorkbook &&
    rootName !== 'workbook'
  ) {
    rejectXml(
      'Invalid Excel workbook XML structure',
    );
  }

  if (
    isSharedStrings &&
    rootName !== 'sst'
  ) {
    rejectXml(
      'Invalid Excel shared string structure',
    );
  }

  if (
    isStyles &&
    rootName !== 'styleSheet'
  ) {
    rejectXml(
      'Invalid Excel style structure',
    );
  }

  // =====================================
  // VERIFY REQUIRED STUDENT WORKSHEET
  // =====================================

  if (
    isWorkbook &&
    !worksheetNames.has(
      STUDENT_IMPORT_CONFIG
        .STUDENT_SHEET_NAME,
    )
  ) {
    rejectXml(
      'Students worksheet was not found',
    );
  }

  // =====================================
  // RETURN VALIDATION RESULT
  // =====================================

  return {
    fileName,

    elements,

    rows,

    cells,

    sharedStrings,

    worksheets,
  };
}