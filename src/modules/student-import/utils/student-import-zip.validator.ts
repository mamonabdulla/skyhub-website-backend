import { BadRequestException } from '@nestjs/common';

import * as yauzl from 'yauzl';

import { Readable } from 'node:stream';

import {
  STUDENT_IMPORT_CONFIG,
} from './student-import.constants';

import {
  validateStudentImportXml,
  STUDENT_IMPORT_XML_LIMITS,
} from './student-import-xml.validator';

// =====================================
// ZIP SECURITY LIMITS
// =====================================

export const STUDENT_IMPORT_ZIP_LIMITS = {
  MAX_ENTRIES: 100,

  MAX_TOTAL_UNCOMPRESSED_SIZE:
    50 * 1024 * 1024,

  MAX_ENTRY_UNCOMPRESSED_SIZE:
    20 * 1024 * 1024,

  MAX_FILENAME_LENGTH: 255,

  VALIDATION_TIMEOUT_MS: 15_000,

  MAX_TOTAL_XML_ELEMENTS: 1_000_000,
} as const;

// =====================================
// ZIP VALIDATION RESULT
// =====================================

export interface StudentImportZipValidationResult {
  compressedSize: number;

  uncompressedSize: number;

  totalEntries: number;

  xmlEntries: number;

  xmlElements: number;

  worksheetEntries: number;
}

// =====================================
// REQUIRED XLSX FILES
// =====================================

const REQUIRED_XLSX_ENTRIES = [
  '[Content_Types].xml',

  '_rels/.rels',

  'xl/workbook.xml',

  'xl/_rels/workbook.xml.rels',
] as const;

// =====================================
// VALIDATE SAFE ENTRY NAME
// =====================================

function isSafeEntryName(
  fileName: string,
): boolean {
  if (
    !fileName ||
    fileName.length >
      STUDENT_IMPORT_ZIP_LIMITS.MAX_FILENAME_LENGTH
  ) {
    return false;
  }

  if (
    fileName.startsWith('/') ||
    fileName.includes('\\') ||
    /^[a-zA-Z]:/.test(fileName) ||
    /[\u0000-\u001f\u007f]/.test(fileName)
  ) {
    return false;
  }

  const normalized = fileName.endsWith('/')
    ? fileName.slice(0, -1)
    : fileName;

  const segments = normalized.split('/');

  if (
    segments.some(
      (segment) =>
        segment === '' ||
        segment === '.' ||
        segment === '..',
    )
  ) {
    return false;
  }

  return true;
}

// =====================================
// CHECK XML COMPONENT
// =====================================

function isXmlComponent(
  fileName: string,
): boolean {
  const normalized =
    fileName.toLowerCase();

  return (
    normalized.endsWith('.xml') ||
    normalized.endsWith('.rels')
  );
}

// =====================================
// CHECK WORKSHEET COMPONENT
// =====================================

function isWorksheetComponent(
  fileName: string,
): boolean {
  return /^xl\/worksheets\/[^/]+\.xml$/i.test(
    fileName,
  );
}

// =====================================
// CHECK UNSUPPORTED ARCHIVE CONTENT
// =====================================

function isUnsupportedArchiveContent(
  fileName: string,
): boolean {
  const lowerName =
    fileName.toLowerCase();

  return (
    lowerName.includes('vbaproject') ||

    lowerName.startsWith('xl/embeddings/') ||

    lowerName.startsWith('xl/activex/') ||

    lowerName.startsWith('xl/externallinks/') ||

    lowerName.startsWith('xl/macrosheets/') ||

    lowerName.startsWith('xl/dialogsheets/') ||

    lowerName.startsWith('xl/oleobjects/')
  );
}

// =====================================
// VALIDATE ZIP ARCHIVE
// =====================================

export async function validateStudentImportZip(
  buffer: Buffer,
): Promise<StudentImportZipValidationResult> {
  // =====================================
  // VALIDATE INPUT BUFFER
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
      'Invalid Excel ZIP signature',
    );
  }

  return new Promise<
    StudentImportZipValidationResult
  >((resolve, reject) => {
    let zipFile: yauzl.ZipFile | null = null;

    let activeStream: Readable | null = null;

    let settled = false;

    let totalEntries = 0;

    let declaredTotalSize = 0;

    let actualTotalSize = 0;

    // =====================================
    // XML VALIDATION COUNTERS
    // =====================================

    let xmlEntries = 0;

    let xmlElements = 0;

    let worksheetEntries = 0;

    let declaredWorksheets: number | null =
      null;

    const entryNames =
      new Set<string>();

    const normalizedEntryNames =
      new Set<string>();

    const deadline =
      Date.now() +
      STUDENT_IMPORT_ZIP_LIMITS
        .VALIDATION_TIMEOUT_MS;

    // =====================================
    // VALIDATION TIMEOUT
    // =====================================

    const timeout = setTimeout(() => {
      fail(
        'Excel archive validation timed out',
      );
    },
    STUDENT_IMPORT_ZIP_LIMITS
      .VALIDATION_TIMEOUT_MS);

    // =====================================
    // CLEANUP
    // =====================================

    function cleanup(): void {
      clearTimeout(timeout);

      if (activeStream) {
        activeStream.destroy();

        activeStream = null;
      }

      if (zipFile) {
        zipFile.close();

        zipFile = null;
      }
    }

    // =====================================
    // REJECT INVALID ARCHIVE
    // =====================================

    function fail(
      message: string | BadRequestException,
    ): void {
      if (settled) {
        return;
      }

      settled = true;

      cleanup();

      reject(
        message instanceof BadRequestException
          ? message
          : new BadRequestException(message),
      );
    }

    // =====================================
    // CHECK VALIDATION DEADLINE
    // =====================================

    function hasTimedOut(): boolean {
      if (Date.now() >= deadline) {
        fail(
          'Excel archive validation timed out',
        );

        return true;
      }

      return false;
    }

    // =====================================
    // OPEN ZIP ARCHIVE
    // =====================================

    yauzl.fromBuffer(
      buffer,

      {
        lazyEntries: true,

        autoClose: false,

        decodeStrings: true,

        validateEntrySizes: true,

        strictFileNames: true,
      },

      (openError, openedZip) => {
        if (settled) {
          openedZip?.close();

          return;
        }

        if (
          openError ||
          !openedZip
        ) {
          fail(
            'Unable to open Excel ZIP archive',
          );

          return;
        }

        zipFile = openedZip;

        // =====================================
        // ZIP ARCHIVE ERROR HANDLER
        // =====================================

        openedZip.on('error', () => {
          fail(
            'Invalid or corrupted Excel ZIP archive',
          );
        });

        if (hasTimedOut()) {
          return;
        }

        // =====================================
        // VALIDATE DECLARED ENTRY COUNT
        // =====================================

        if (
          !Number.isSafeInteger(
            openedZip.entryCount,
          ) ||

          openedZip.entryCount < 1 ||

          openedZip.entryCount >
            STUDENT_IMPORT_ZIP_LIMITS
              .MAX_ENTRIES
        ) {
          fail(
            'Excel archive contains an invalid number of files',
          );

          return;
        }

        // =====================================
        // PROCESS EACH ZIP ENTRY
        // =====================================

        openedZip.on(
          'entry',

          (entry: yauzl.Entry) => {
            if (
              settled ||
              hasTimedOut()
            ) {
              return;
            }

            totalEntries++;

            // =====================================
            // MAXIMUM ENTRY COUNT
            // =====================================

            if (
              totalEntries >
              STUDENT_IMPORT_ZIP_LIMITS
                .MAX_ENTRIES
            ) {
              fail(
                'Excel archive contains too many files',
              );

              return;
            }

            const fileName =
              entry.fileName;

            // =====================================
            // VALIDATE ENTRY PATH
            // =====================================

            if (
              !isSafeEntryName(fileName)
            ) {
              fail(
                'Excel archive contains an unsafe file path',
              );

              return;
            }

            // =====================================
            // DUPLICATE ENTRY DETECTION
            // =====================================

            const normalizedName =
              fileName
                .replace(/\/$/, '')
                .toLowerCase();

            if (
              normalizedEntryNames.has(
                normalizedName,
              )
            ) {
              fail(
                'Excel archive contains duplicate file entries',
              );

              return;
            }

            normalizedEntryNames.add(
              normalizedName,
            );

            entryNames.add(fileName);

            // =====================================
            // REJECT ENCRYPTED ENTRIES
            // =====================================

            if (
              (
                entry.generalPurposeBitFlag &
                0x41
              ) !== 0
            ) {
              fail(
                'Encrypted Excel archives are not allowed',
              );

              return;
            }

            // =====================================
            // SUPPORTED COMPRESSION METHODS
            // =====================================

            if (
              entry.compressionMethod !== 0 &&
              entry.compressionMethod !== 8
            ) {
              fail(
                'Unsupported Excel compression method',
              );

              return;
            }

            // =====================================
            // VALIDATE ENTRY SIZES
            // =====================================

            if (
              !Number.isSafeInteger(
                entry.compressedSize,
              ) ||

              !Number.isSafeInteger(
                entry.uncompressedSize,
              ) ||

              entry.compressedSize < 0 ||

              entry.uncompressedSize < 0 ||

              entry.compressedSize >
                buffer.length
            ) {
              fail(
                'Excel archive contains invalid file sizes',
              );

              return;
            }

            // =====================================
            // MAXIMUM SINGLE ENTRY SIZE
            // =====================================

            if (
              entry.uncompressedSize >
              STUDENT_IMPORT_ZIP_LIMITS
                .MAX_ENTRY_UNCOMPRESSED_SIZE
            ) {
              fail(
                'An Excel archive file exceeds the allowed decompression size',
              );

              return;
            }

            // =====================================
            // MAXIMUM DECLARED TOTAL SIZE
            // =====================================

            declaredTotalSize +=
              entry.uncompressedSize;

            if (
              declaredTotalSize >
              STUDENT_IMPORT_ZIP_LIMITS
                .MAX_TOTAL_UNCOMPRESSED_SIZE
            ) {
              fail(
                'Excel archive exceeds the maximum uncompressed size',
              );

              return;
            }

            // =====================================
            // REJECT UNSUPPORTED CONTENT
            // =====================================

            if (
              isUnsupportedArchiveContent(
                fileName,
              )
            ) {
              fail(
                'Excel files containing macros, embedded objects or external workbook links are not allowed',
              );

              return;
            }

            // =====================================
            // SKIP EMPTY DIRECTORY ENTRIES
            // =====================================

            if (
              fileName.endsWith('/')
            ) {
              if (
                entry.uncompressedSize !== 0
              ) {
                fail(
                  'Invalid Excel directory entry',
                );

                return;
              }

              openedZip.readEntry();

              return;
            }

            // =====================================
            // IDENTIFY XML COMPONENT
            // =====================================

            const shouldValidateXml =
              isXmlComponent(fileName);

            const isWorksheet =
              isWorksheetComponent(fileName);

            // =====================================
            // COUNT ACTUAL WORKSHEET FILES
            // =====================================

            if (isWorksheet) {
              worksheetEntries++;

              if (
                worksheetEntries >
                STUDENT_IMPORT_XML_LIMITS
                  .MAX_WORKSHEETS
              ) {
                fail(
                  'Excel archive contains too many worksheet files',
                );

                return;
              }
            }

            // =====================================
            // CHECK XML SIZE LIMIT
            // =====================================

            if (
              shouldValidateXml &&
              entry.uncompressedSize >
                STUDENT_IMPORT_XML_LIMITS
                  .MAX_XML_SIZE
            ) {
              fail(
                'Excel XML component exceeds the allowed size',
              );

              return;
            }

            // =====================================
            // READ ACTUAL DECOMPRESSED DATA
            // =====================================

            openedZip.openReadStream(
              entry,

              (
                streamError,
                stream,
              ) => {
                if (settled) {
                  stream?.destroy();

                  return;
                }

                if (
                  streamError ||
                  !stream
                ) {
                  fail(
                    'Unable to decompress Excel archive entry',
                  );

                  return;
                }

                activeStream = stream;

                let actualEntrySize = 0;

                // Allocate only for XML files.
                // Declared size has already been checked.

                const xmlBuffer =
                  shouldValidateXml
                    ? Buffer.alloc(
                        entry.uncompressedSize,
                      )
                    : null;

                // =====================================
                // COUNT DECOMPRESSED BYTES
                // =====================================

                stream.on(
                  'data',

                  (chunk: Buffer) => {
                    if (
                      settled ||
                      hasTimedOut()
                    ) {
                      return;
                    }

                    const previousEntrySize =
                      actualEntrySize;

                    actualEntrySize +=
                      chunk.length;

                    actualTotalSize +=
                      chunk.length;

                    // =====================================
                    // SINGLE ENTRY SIZE VALIDATION
                    // =====================================

                    if (
                      actualEntrySize >
                        STUDENT_IMPORT_ZIP_LIMITS
                          .MAX_ENTRY_UNCOMPRESSED_SIZE ||

                      actualEntrySize >
                        entry.uncompressedSize
                    ) {
                      fail(
                        'Excel entry exceeds its allowed decompression size',
                      );

                      return;
                    }

                    // =====================================
                    // TOTAL DECOMPRESSION LIMIT
                    // =====================================

                    if (
                      actualTotalSize >
                      STUDENT_IMPORT_ZIP_LIMITS
                        .MAX_TOTAL_UNCOMPRESSED_SIZE
                    ) {
                      fail(
                        'Excel archive exceeds the maximum decompression size',
                      );

                      return;
                    }

                    // =====================================
                    // STORE XML CONTENT
                    // =====================================

                    if (xmlBuffer) {
                      chunk.copy(
                        xmlBuffer,

                        previousEntrySize,
                      );
                    }
                  },
                );

                // =====================================
                // DECOMPRESSION ERROR
                // =====================================

                stream.on(
                  'error',

                  () => {
                    fail(
                      'Invalid compressed data inside Excel archive',
                    );
                  },
                );

                // =====================================
                // VERIFY ACTUAL ENTRY SIZE
                // =====================================

                stream.on(
                  'end',

                  () => {
                    activeStream = null;

                    if (
                      settled ||
                      hasTimedOut()
                    ) {
                      return;
                    }

                    if (
                      actualEntrySize !==
                      entry.uncompressedSize
                    ) {
                      fail(
                        'Excel archive entry size verification failed',
                      );

                      return;
                    }

                    // =====================================
                    // VALIDATE XML STRUCTURE
                    // =====================================

                    if (xmlBuffer) {
                      try {
                        const xmlResult =
                          validateStudentImportXml(
                            fileName,

                            xmlBuffer,
                          );

                        xmlEntries++;

                        xmlElements +=
                          xmlResult.elements;

                        // =====================================
                        // ARCHIVE-WIDE XML ELEMENT LIMIT
                        // =====================================

                        if (
                          xmlElements >
                          STUDENT_IMPORT_ZIP_LIMITS
                            .MAX_TOTAL_XML_ELEMENTS
                        ) {
                          fail(
                            'Excel archive contains too many XML elements',
                          );

                          return;
                        }

                        // =====================================
                        // GET DECLARED WORKSHEET COUNT
                        // =====================================

                        if (
                          fileName.toLowerCase() ===
                          'xl/workbook.xml'
                        ) {
                          declaredWorksheets =
                            xmlResult.worksheets;
                        }
                      } catch (error) {
                        if (
                          error instanceof
                          BadRequestException
                        ) {
                          fail(error);
                        } else {
                          fail(
                            'Unable to validate Excel XML structure',
                          );
                        }

                        return;
                      }
                    }

                    // =====================================
                    // CHECK TIME AFTER XML PARSING
                    // =====================================

                    if (hasTimedOut()) {
                      return;
                    }

                    // =====================================
                    // PROCESS NEXT ZIP ENTRY
                    // =====================================

                    openedZip.readEntry();
                  },
                );
              },
            );
          },
        );

        // =====================================
        // COMPLETE ARCHIVE VALIDATION
        // =====================================

        openedZip.on('end', () => {
          if (
            settled ||
            hasTimedOut()
          ) {
            return;
          }

          // =====================================
          // VERIFY ARCHIVE ENTRY COUNT
          // =====================================

          if (
            totalEntries !==
            openedZip.entryCount
          ) {
            fail(
              'Excel archive entry count mismatch',
            );

            return;
          }

          // =====================================
          // VERIFY TOTAL DECOMPRESSED SIZE
          // =====================================

          if (
            actualTotalSize !==
            declaredTotalSize
          ) {
            fail(
              'Excel archive size verification failed',
            );

            return;
          }

          // =====================================
          // VERIFY REQUIRED XLSX COMPONENTS
          // =====================================

          for (
            const requiredEntry of
            REQUIRED_XLSX_ENTRIES
          ) {
            if (
              !entryNames.has(requiredEntry)
            ) {
              fail(
                'Excel archive is missing required workbook components',
              );

              return;
            }
          }

          // =====================================
          // VERIFY ACTUAL WORKSHEET COUNT
          // =====================================

          if (
            worksheetEntries < 1 ||

            worksheetEntries >
              STUDENT_IMPORT_XML_LIMITS
                .MAX_WORKSHEETS
          ) {
            fail(
              'Excel archive contains an invalid number of worksheets',
            );

            return;
          }

          // =====================================
          // VERIFY DECLARED WORKSHEET COUNT
          // =====================================

          if (
            declaredWorksheets === null ||

            declaredWorksheets < 1 ||

            declaredWorksheets >
              STUDENT_IMPORT_XML_LIMITS
                .MAX_WORKSHEETS
          ) {
            fail(
              'Excel workbook contains invalid worksheet declarations',
            );

            return;
          }

          // =====================================
          // MATCH DECLARED AND ACTUAL SHEETS
          // =====================================

          if (
            declaredWorksheets !==
            worksheetEntries
          ) {
            fail(
              'Excel workbook worksheet count does not match archive contents',
            );

            return;
          }

          // =====================================
          // VERIFY XML COMPONENT VALIDATION
          // =====================================

          if (
            xmlEntries <
            REQUIRED_XLSX_ENTRIES.length +
              worksheetEntries
          ) {
            fail(
              'Excel archive contains incomplete XML components',
            );

            return;
          }

          // =====================================
          // VALIDATION COMPLETED
          // =====================================

          settled = true;

          cleanup();

          resolve({
            compressedSize:
              buffer.length,

            uncompressedSize:
              actualTotalSize,

            totalEntries,

            xmlEntries,

            xmlElements,

            worksheetEntries,
          });
        });

        // =====================================
        // START READING THE ARCHIVE
        // =====================================

        openedZip.readEntry();
      },
    );
  });
}