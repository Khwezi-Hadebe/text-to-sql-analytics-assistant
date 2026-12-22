/**
 * Shared setup for integration tests: a throwaway database on the local PostgreSQL server,
 * loaded from tests/fixtures/loans_sample.csv. Tests are skipped when no server is reachable.
 */
import { fileURLToPath } from "node:url";

import { Client } from "pg";

import { loadWarehouse } from "@/warehouse/loader";

export const TEST_DB_NAME = "text_to_sql_analytics_assistant_test";
export const FIXTURE_CSV = fileURLToPath(new URL("../fixtures/loans_sample.csv", import.meta.url));

const serverUrl = process.env.TEST_POSTGRES_URL ?? "postgres://localhost:5432/postgres";

export function testDatabaseUrl(): string {
  const url = new URL(serverUrl);
  url.pathname = `/${TEST_DB_NAME}`;
  return url.toString();
}

/** True when a local PostgreSQL server accepts connections. Checked once per run. */
export async function postgresAvailable(): Promise<boolean> {
  const client = new Client({ connectionString: serverUrl, connectionTimeoutMillis: 2000 });
  try {
    await client.connect();
    await client.end();
    return true;
  } catch {
    return false;
  }
}

async function ensureDatabase(): Promise<void> {
  const client = new Client({ connectionString: serverUrl });
  await client.connect();
  try {
    const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [
      TEST_DB_NAME,
    ]);
    if (rowCount === 0) await client.query(`CREATE DATABASE ${TEST_DB_NAME}`);
  } finally {
    await client.end();
  }
}

/** Creates the test database if needed, loads the fixture, and returns a connected client. */
export async function loadFixtureWarehouse(
  options: { keepStaging?: boolean } = {},
): Promise<Client> {
  await ensureDatabase();
  const client = new Client({ connectionString: testDatabaseUrl() });
  await client.connect();
  await loadWarehouse(client, { csvPath: FIXTURE_CSV, keepStaging: options.keepStaging });
  return client;
}
