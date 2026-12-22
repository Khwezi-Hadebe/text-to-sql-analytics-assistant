/**
 * The connection pool for the read-only role, with result types the UI and the evaluation
 * can use directly: numbers as numbers and dates as plain `YYYY-MM-DD` strings.
 */
import pg from "pg";

import type { ReadOnlyDbConfig } from "@/lib/config";

const { Pool, types } = pg;

const OID = { int8: 20, numeric: 1700, date: 1082, timestamp: 1114, timestamptz: 1184 } as const;

/** Type parsers for this pool only (the global pg defaults are left alone). */
const resultTypes = {
  getTypeParser(oid: number, format?: "text" | "binary") {
    if (oid === OID.int8 || oid === OID.numeric) return (value: string) => Number(value);
    if (oid === OID.date || oid === OID.timestamp || oid === OID.timestamptz) {
      return (value: string) => value;
    }
    return types.getTypeParser(oid, format);
  },
} as pg.CustomTypesConfig;

export function createReadOnlyPool(config: ReadOnlyDbConfig): pg.Pool {
  return new Pool({
    connectionString: config.connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    application_name: "text-to-sql-assistant",
    types: resultTypes,
  });
}
