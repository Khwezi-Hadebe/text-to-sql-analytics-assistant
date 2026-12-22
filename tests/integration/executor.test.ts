import type { Client, Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { formatCatalog, loadSchemaCatalog } from "@/lib/db/catalog";
import { executeReadOnly } from "@/lib/db/executor";
import { createReadOnlyPool } from "@/lib/db/pool";

import { loadFixtureWarehouse, postgresAvailable, testDatabaseUrl } from "./testDatabase";

const available = await postgresAvailable();

describe.skipIf(!available)("read-only executor and schema catalog (PostgreSQL)", () => {
  let admin: Client;
  let pool: Pool;
  const limits = { timeoutMs: 2000, maxRows: 5 };

  beforeAll(async () => {
    admin = await loadFixtureWarehouse();
    pool = createReadOnlyPool({
      connectionString: testDatabaseUrl(),
      queryTimeoutMs: 2000,
      maxResultRows: 5,
    });
  });

  afterAll(async () => {
    await pool?.end();
    await admin?.end();
  });

  it("returns typed columns and rows", async () => {
    const result = await executeReadOnly(
      pool,
      "SELECT grade, count(*) AS loans, sum(funded_amount) AS funded, min(issue_month) AS first FROM mart.fact_loan WHERE grade = 'A' GROUP BY grade",
      limits,
    );
    expect(result.columns.map((c) => c.name)).toEqual(["grade", "loans", "funded", "first"]);
    expect(result.rows).toEqual([["A", 2, 18000, "2010-01-01"]]);
    expect(result.truncated).toBe(false);
  });

  it("keeps duplicate column names and the query's own ordering", async () => {
    const result = await executeReadOnly(
      pool,
      "SELECT loan_id AS id, loan_id AS id FROM mart.fact_loan ORDER BY loan_id DESC",
      { timeoutMs: 2000, maxRows: 100 },
    );
    expect(result.columns.map((c) => c.name)).toEqual(["id", "id"]);
    expect(result.rows[0]).toEqual([1008, 1008]);
  });

  it("caps the rows and says so", async () => {
    const result = await executeReadOnly(pool, "SELECT loan_id FROM mart.fact_loan", limits);
    expect(result.rowCount).toBe(5);
    expect(result.truncated).toBe(true);
  });

  it("cancels a query that runs past the timeout", async () => {
    await expect(
      executeReadOnly(pool, "SELECT pg_sleep(1)", { timeoutMs: 100, maxRows: 1 }),
    ).rejects.toMatchObject({ code: "57014" });
  });

  it("cannot write even if a write gets past the guard", async () => {
    await expect(
      executeReadOnly(
        pool,
        "WITH gone AS (DELETE FROM mart.fact_loan RETURNING 1) SELECT count(*) FROM gone",
        limits,
      ),
    ).rejects.toThrow();
    const { rows } = await admin.query("SELECT count(*)::int AS n FROM mart.fact_loan");
    expect(rows[0].n).toBe(8);
  });

  it("describes the mart from the database's own comments and statistics", async () => {
    const catalog = await loadSchemaCatalog(pool);
    expect(catalog.asOfMonth).toBe("2019-03");
    expect(catalog.tables.map((t) => t.name)).toEqual([
      "dim_loan_status",
      "dim_region",
      "dim_state",
      "fact_loan",
      "portfolio_snapshot",
    ]);
    const text = formatCatalog(catalog);
    expect(text).toContain("TABLE mart.fact_loan -- One row per personal loan");
    expect(text).toContain("grade character(1) -- Lending Club risk grade, A (safest) to G");
    // Value lists come from pg_stats and only appear for columns with a small, known number
    // of distinct values. That holds on the full data, not on an eight-row fixture.
  });
});
