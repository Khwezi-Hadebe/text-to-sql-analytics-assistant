/**
 * Runs one already-checked SELECT safely:
 *   - inside a READ ONLY transaction that is always rolled back;
 *   - with a per-query statement timeout;
 *   - through a cursor, fetching at most `maxRows + 1` rows so a huge result never reaches
 *     Node's memory, and we still know whether it was cut short.
 */
import type { Pool } from "pg";

export interface QueryColumn {
  name: string;
  /** PostgreSQL type OID, used to right-align numbers in the UI. */
  dataTypeId: number;
}

export type QueryRow = unknown[];

export interface QueryResult {
  columns: QueryColumn[];
  rows: QueryRow[];
  rowCount: number;
  truncated: boolean;
  durationMs: number;
}

export interface ExecuteOptions {
  timeoutMs: number;
  maxRows: number;
}

/** Executes `sql` (one SELECT, no trailing semicolon) and returns at most `maxRows` rows. */
export async function executeReadOnly(
  pool: Pool,
  sql: string,
  options: ExecuteOptions,
): Promise<QueryResult> {
  const started = performance.now();
  const client = await pool.connect();
  try {
    await client.query("BEGIN TRANSACTION READ ONLY");
    await client.query(`SET LOCAL statement_timeout = ${Math.floor(options.timeoutMs)}`);
    await client.query(`DECLARE assistant_cursor NO SCROLL CURSOR FOR ${sql}\n`);
    const result = await client.query({
      text: `FETCH FORWARD ${options.maxRows + 1} FROM assistant_cursor`,
      rowMode: "array",
    });
    const truncated = result.rows.length > options.maxRows;
    const rows = truncated ? result.rows.slice(0, options.maxRows) : result.rows;
    return {
      columns: result.fields.map((field) => ({ name: field.name, dataTypeId: field.dataTypeID })),
      rows,
      rowCount: rows.length,
      truncated,
      durationMs: Math.round(performance.now() - started),
    };
  } finally {
    await client.query("ROLLBACK").catch(() => undefined);
    client.release();
  }
}
