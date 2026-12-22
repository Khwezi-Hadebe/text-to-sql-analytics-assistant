/**
 * Builds the warehouse: CSV -> stg.loan_raw (COPY) -> mart star schema -> read-only role.
 *
 * Postgres does all of the typing and business rules in sql/warehouse/*.sql; this module
 * only orders the steps, streams the file and handles transactions.
 */
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

import type { Client } from "pg";
import { from as copyFrom } from "pg-copy-streams";

import { copyStatement, parseHeader, readHeaderLine, stagingTableDdl } from "./csvHeader";

const SQL_DIR = new URL("../../sql/warehouse/", import.meta.url);

export async function readSqlFile(name: string): Promise<string> {
  return readFile(new URL(name, SQL_DIR), "utf8");
}

export interface LoadOptions {
  csvPath: string;
  /** Sets the analytics_reader password when given. Tests leave it out. */
  readOnlyPassword?: string;
  /** Keep stg.loan_raw after the build (useful when debugging the SQL). */
  keepStaging?: boolean;
  log?: (message: string) => void;
}

export interface LoadSummary {
  loans: number;
  asOfMonth: string;
  seconds: number;
}

async function inTransaction(client: Client, work: () => Promise<void>): Promise<void> {
  await client.query("BEGIN");
  try {
    await work();
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function copyCsvIntoStaging(client: Client, csvPath: string, columns: string[]) {
  await client.query(stagingTableDdl(columns));
  const copyStream = client.query(copyFrom(copyStatement(columns)));
  await pipeline(createReadStream(csvPath), copyStream);
}

export async function loadWarehouse(client: Client, options: LoadOptions): Promise<LoadSummary> {
  const log = options.log ?? (() => {});
  const started = Date.now();

  const columns = parseHeader(await readHeaderLine(options.csvPath));
  log(`Header has ${columns.length} columns; all required columns present.`);

  await client.query(await readSqlFile("010_schemas.sql"));
  await client.query(await readSqlFile("020_dimensions.sql"));

  log("Copying the CSV into stg.loan_raw ...");
  await copyCsvIntoStaging(client, options.csvPath, columns);

  log("Building mart.fact_loan ...");
  await inTransaction(client, async () => {
    await client.query(await readSqlFile("030_fact_loan.sql"));
  });

  log("Granting the read-only role ...");
  await client.query(await readSqlFile("040_readonly_role.sql"));
  if (options.readOnlyPassword) {
    const password = client.escapeLiteral(options.readOnlyPassword);
    await client.query(`ALTER ROLE analytics_reader PASSWORD ${password}`);
  }

  if (!options.keepStaging) {
    await client.query("DROP TABLE IF EXISTS stg.loan_raw");
  }

  const { rows } = await client.query<{ loans: string; as_of_month: string }>(
    `SELECT (SELECT count(*) FROM mart.fact_loan) AS loans,
            to_char(as_of_month, 'YYYY-MM') AS as_of_month
     FROM mart.portfolio_snapshot`,
  );
  const summary = rows[0];
  if (!summary) throw new Error("mart.portfolio_snapshot is empty after the build");
  return {
    loans: Number(summary.loans),
    asOfMonth: summary.as_of_month,
    seconds: Math.round((Date.now() - started) / 1000),
  };
}
