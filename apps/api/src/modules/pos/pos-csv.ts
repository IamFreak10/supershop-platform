import type { PosImportRowError } from '@supershop/contracts';

export interface ParsedCsvRow {
  rowNumber: number;
  values: Record<string, string>;
}

export interface ParsedCsv {
  headers: string[];
  rows: ParsedCsvRow[];
  headerErrors: PosImportRowError[];
}

export function parseCsvText(csv: string): ParsedCsv {
  const text = csv
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field.length === 0) {
      quoted = true;
    } else if (char === ',') {
      record.push(field.trim());
      field = '';
    } else if (char === '\n') {
      record.push(field.trim());
      if (record.some((value) => value.length > 0)) records.push(record);
      record = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (quoted) {
    return {
      headers: [],
      rows: [],
      headerErrors: [{ rowNumber: 1, field: 'csv', reason: 'Unclosed quoted CSV field.' }],
    };
  }
  record.push(field.trim());
  if (record.some((value) => value.length > 0)) records.push(record);

  if (records.length === 0) {
    return {
      headers: [],
      rows: [],
      headerErrors: [{ rowNumber: 1, field: 'csv', reason: 'CSV file is empty.' }],
    };
  }

  const headers = records[0]!.map((header) =>
    header
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_'),
  );
  const duplicateHeaders = headers.filter(
    (header, index) => header.length > 0 && headers.indexOf(header) !== index,
  );
  const headerErrors: PosImportRowError[] = [
    ...Array.from(new Set(duplicateHeaders)).map((header) => ({
      rowNumber: 1,
      field: header,
      reason: `Duplicate CSV header "${header}".`,
    })),
  ];
  const rows = records.slice(1).map((values, recordIndex) => {
    const row: Record<string, string> = {};
    headers.forEach((header, columnIndex) => {
      row[header] = (values[columnIndex] ?? '').trim();
    });
    return { rowNumber: recordIndex + 2, values: row };
  });
  return { headers, rows, headerErrors };
}

export function validateRequiredHeaders(
  parsed: ParsedCsv,
  required: readonly string[],
): PosImportRowError[] {
  const missing = required.filter((header) => !parsed.headers.includes(header));
  return [
    ...parsed.headerErrors,
    ...missing.map((header) => ({
      rowNumber: 1,
      field: header,
      reason: `Missing required CSV header "${header}".`,
    })),
  ];
}

export function sha256Text(value: string): string {
  const crypto = require('node:crypto') as typeof import('node:crypto');
  return crypto.createHash('sha256').update(value).digest('hex');
}
