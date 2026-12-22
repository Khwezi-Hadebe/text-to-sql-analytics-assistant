import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { loadFixtureWarehouse, postgresAvailable } from "./testDatabase";

const available = await postgresAvailable();

/**
 * Checks the database-level guardrail on its own, as analytics_reader (via SET ROLE, so the
 * test does not need the role's password).
 */
describe.skipIf(!available)("analytics_reader role (PostgreSQL)", () => {
  let client: Client;

  beforeAll(async () => {
    client = await loadFixtureWarehouse({ keepStaging: true });
  });

  afterAll(async () => {
    await client?.query("RESET ROLE");
    await client?.end();
  });

  async function asReader(sql: string) {
    await client.query("BEGIN");
    try {
      await client.query("SET LOCAL ROLE analytics_reader");
      return await client.query(sql);
    } finally {
      await client.query("ROLLBACK");
    }
  }

  it("can read the mart", async () => {
    const result = await asReader("SELECT count(*) AS n FROM mart.fact_loan");
    expect(Number(result.rows[0].n)).toBe(8);
  });

  it("cannot change data", async () => {
    await expect(asReader("DELETE FROM mart.fact_loan")).rejects.toThrow(/permission denied/);
    await expect(asReader("UPDATE mart.dim_region SET region_name = 'x'")).rejects.toThrow(
      /permission denied/,
    );
  });

  it("cannot create objects", async () => {
    await expect(asReader("CREATE TABLE mart.sneaky (a int)")).rejects.toThrow(/permission denied/);
    await expect(asReader("CREATE TABLE public.sneaky (a int)")).rejects.toThrow(
      /permission denied/,
    );
  });

  it("cannot see the staging schema", async () => {
    await expect(asReader("SELECT count(*) FROM stg.loan_raw")).rejects.toThrow(
      /permission denied/,
    );
  });

  it("has read-only transactions and a statement timeout as role defaults", async () => {
    const { rows } = await client.query(
      `SELECT unnest(setconfig) AS setting FROM pg_db_role_setting
       WHERE setrole = 'analytics_reader'::regrole`,
    );
    const settings = rows.map((r) => r.setting);
    expect(settings).toContain("default_transaction_read_only=on");
    expect(settings).toContain("statement_timeout=15s");
  });
});
