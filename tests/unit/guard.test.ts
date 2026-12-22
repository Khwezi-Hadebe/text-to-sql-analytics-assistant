import { describe, expect, it } from "vitest";

import { checkSql, stripTrailingSemicolons, type GuardOptions } from "@/lib/sql/guard";

const options: GuardOptions = {
  allowedSchema: "mart",
  allowedTables: ["fact_loan", "dim_loan_status", "dim_state", "dim_region"],
};

async function reasonFor(sql: string): Promise<string> {
  const result = await checkSql(sql, options);
  if (result.ok) throw new Error(`Expected "${sql}" to be rejected`);
  return result.reason;
}

describe("SQL guard: allowed queries", () => {
  it.each([
    "SELECT count(*) FROM fact_loan",
    "SELECT grade, avg(interest_rate) FROM mart.fact_loan GROUP BY grade ORDER BY grade;",
    `WITH resolved AS (
       SELECT f.grade, s.is_default FROM fact_loan f JOIN dim_loan_status s USING (loan_status)
       WHERE s.is_resolved
     )
     SELECT grade, round(100.0 * avg(is_default::int), 1) FROM resolved GROUP BY grade`,
    "SELECT r.region_name, count(*) FROM fact_loan f JOIN dim_state USING (state_code) JOIN dim_region r USING (region_code) GROUP BY 1",
    "SELECT 1 + 1",
    "SELECT grade FROM fact_loan UNION ALL SELECT 'Z'",
    "SELECT date_trunc('year', issue_month), percentile_cont(0.5) WITHIN GROUP (ORDER BY fico_score) FROM fact_loan GROUP BY 1",
  ])("allows %s", async (sql) => {
    const result = await checkSql(sql, options);
    expect(result.ok).toBe(true);
  });

  it("reports the tables a query reads and strips the trailing semicolon", async () => {
    const result = await checkSql(
      "SELECT * FROM fact_loan f JOIN dim_loan_status s USING (loan_status);;  ",
      options,
    );
    expect(result).toEqual({
      ok: true,
      sql: "SELECT * FROM fact_loan f JOIN dim_loan_status s USING (loan_status)",
      tables: ["dim_loan_status", "fact_loan"],
    });
  });
});

describe("SQL guard: rejected queries", () => {
  it.each([
    ["DELETE FROM fact_loan", /Only SELECT queries are allowed \(this is DELETE\)/],
    ["UPDATE fact_loan SET grade = 'A'", /Only SELECT/],
    ["INSERT INTO dim_region VALUES ('X', 'Y')", /Only SELECT/],
    ["DROP TABLE fact_loan", /Only SELECT/],
    ["TRUNCATE fact_loan", /Only SELECT/],
    ["GRANT SELECT ON fact_loan TO public", /Only SELECT/],
    ["SET statement_timeout = 0", /Only SELECT/],
    ["COPY fact_loan TO '/tmp/x.csv'", /Only SELECT/],
    ["EXPLAIN ANALYZE SELECT 1", /Only SELECT/],
    ["SELECT 1; DELETE FROM fact_loan", /one SQL statement/],
    ["SELECT 1; SELECT 2", /one SQL statement/],
  ])("rejects %s", async (sql, reason) => {
    expect(await reasonFor(sql)).toMatch(reason);
  });

  it("rejects a write hidden inside a CTE", async () => {
    expect(
      await reasonFor("WITH gone AS (DELETE FROM fact_loan RETURNING *) SELECT count(*) FROM gone"),
    ).toMatch(/A DELETE inside the query/);
  });

  it("rejects SELECT INTO and row locks", async () => {
    expect(await reasonFor("SELECT * INTO copy_of_loans FROM fact_loan")).toMatch(/SELECT INTO/);
    expect(await reasonFor("SELECT * FROM fact_loan FOR UPDATE")).toMatch(/Row locking/);
  });

  it("rejects system catalogs and other schemas, qualified or not", async () => {
    expect(await reasonFor("SELECT * FROM pg_roles")).toMatch(/pg_roles is not available/);
    expect(await reasonFor("SELECT * FROM pg_catalog.pg_authid")).toMatch(/pg_catalog.pg_authid/);
    expect(await reasonFor("SELECT * FROM information_schema.tables")).toMatch(/not available/);
    expect(await reasonFor("SELECT * FROM stg.loan_raw")).toMatch(/stg.loan_raw/);
    expect(await reasonFor("SELECT * FROM public.fact_loan")).toMatch(/public.fact_loan/);
  });

  it("does not let a CTE name hide a schema-qualified table", async () => {
    expect(await reasonFor("WITH loan_raw AS (SELECT 1) SELECT * FROM stg.loan_raw")).toMatch(
      /stg.loan_raw/,
    );
  });

  it.each([
    "SELECT pg_sleep(60)",
    "SELECT pg_catalog.pg_sleep(60)",
    "SELECT pg_read_file('/etc/passwd')",
    "SELECT set_config('statement_timeout', '0', false)",
    "SELECT current_setting('data_directory')",
    "SELECT query_to_xml('delete from fact_loan', true, true, '')",
    "SELECT count(*) FROM fact_loan WHERE pg_advisory_lock(1) IS NOT NULL",
    "SELECT lo_import('/etc/passwd')",
  ])("rejects dangerous function call %s", async (sql) => {
    expect(await reasonFor(sql)).toMatch(/Function .* is not allowed/);
  });

  it("rejects empty input and syntax errors with a useful reason", async () => {
    expect(await reasonFor("  ;  ")).toMatch(/empty/);
    expect(await reasonFor("SELEC grade FROM fact_loan")).toMatch(/does not parse/);
  });
});

describe("stripTrailingSemicolons", () => {
  it("keeps semicolons inside the query text", () => {
    expect(stripTrailingSemicolons("SELECT ';' AS s;\n")).toBe("SELECT ';' AS s");
  });
});
