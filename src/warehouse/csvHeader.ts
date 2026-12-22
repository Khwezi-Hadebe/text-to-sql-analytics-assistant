/** Reading the CSV header and turning it into a text-only staging table. */
import { open } from "node:fs/promises";

import { REQUIRED_COLUMNS } from "./dataset";

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

/** Reads the first line of a CSV file without loading the whole file. */
export async function readHeaderLine(csvPath: string): Promise<string> {
  const file = await open(csvPath, "r");
  try {
    const buffer = Buffer.alloc(64 * 1024);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    const text = buffer.subarray(0, bytesRead).toString("utf8");
    const end = text.search(/\r?\n/);
    if (end === -1) throw new Error(`${csvPath}: no header line found`);
    return text.slice(0, end);
  } finally {
    await file.close();
  }
}

/**
 * Splits the header into column names and checks they are safe SQL identifiers and that
 * every column the warehouse build needs is present.
 */
export function parseHeader(headerLine: string): string[] {
  const columns = headerLine.split(",").map((name) => name.trim().replace(/^"|"$/g, ""));
  const invalid = columns.filter((name) => !IDENTIFIER.test(name));
  if (invalid.length > 0) {
    throw new Error(`Unexpected column names in CSV header: ${invalid.join(", ")}`);
  }
  const missing = REQUIRED_COLUMNS.filter((name) => !columns.includes(name));
  if (missing.length > 0) {
    throw new Error(`CSV is missing required columns: ${missing.join(", ")}`);
  }
  return columns;
}

/** CREATE TABLE for stg.loan_raw: one text column per CSV column, in file order. */
export function stagingTableDdl(columns: string[]): string {
  const columnList = columns.map((name) => `    "${name}" text`).join(",\n");
  return `DROP TABLE IF EXISTS stg.loan_raw;\nCREATE UNLOGGED TABLE stg.loan_raw (\n${columnList}\n);`;
}

/** COPY statement that streams the file (header included) into stg.loan_raw. */
export function copyStatement(columns: string[]): string {
  const columnList = columns.map((name) => `"${name}"`).join(", ");
  return `COPY stg.loan_raw (${columnList}) FROM STDIN WITH (FORMAT csv, HEADER true)`;
}
