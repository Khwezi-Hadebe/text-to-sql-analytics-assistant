import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { loadWarehouse } from "@/warehouse/loader";

import { loadFixtureWarehouse, postgresAvailable } from "./testDatabase";

const available = await postgresAvailable();

describe.skipIf(!available)("warehouse loader (PostgreSQL)", () => {
  let client: Client;

  beforeAll(async () => {
    client = await loadFixtureWarehouse();
  });

  afterAll(async () => {
    await client?.end();
  });

  async function scalar<T>(sql: string): Promise<T> {
    const { rows } = await client.query(sql);
    return Object.values(rows[0] as object)[0] as T;
  }

  it("loads every loan and skips the summary footer line", async () => {
    expect(Number(await scalar("SELECT count(*) FROM mart.fact_loan"))).toBe(8);
  });

  it("takes the as-of month from the latest payment", async () => {
    expect(
      await scalar("SELECT to_char(as_of_month, 'YYYY-MM') FROM mart.portfolio_snapshot"),
    ).toBe("2019-03");
  });

  it("computes the default rate over resolved loans only (3 of 6)", async () => {
    const rate = await scalar<string>(`
      SELECT round(avg(s.is_default::int) FILTER (WHERE s.is_resolved), 2)
      FROM mart.fact_loan f JOIN mart.dim_loan_status s USING (loan_status)`);
    expect(Number(rate)).toBe(0.5);
  });

  it("computes principal loss for defaulted loans only", async () => {
    const { rows } = await client.query(
      "SELECT loan_id, principal_loss FROM mart.fact_loan WHERE principal_loss > 0 ORDER BY loan_id",
    );
    expect(rows.map((r) => [Number(r.loan_id), Number(r.principal_loss)])).toEqual([
      [1002, 7000],
      [1004, 200],
      [1008, 3500],
    ]);
  });

  it("types terms, months on book, maturity and employment years", async () => {
    const { rows } = await client.query(
      `SELECT term_months, months_on_book, is_matured, employment_years, fico_score
       FROM mart.fact_loan WHERE loan_id IN (1002, 1003, 1005, 1007) ORDER BY loan_id`,
    );
    expect(rows).toEqual([
      {
        term_months: 36,
        months_on_book: 15,
        is_matured: true,
        employment_years: 3,
        fico_score: 682,
      },
      {
        term_months: 60,
        months_on_book: 21,
        is_matured: false,
        employment_years: 5,
        fico_score: 702,
      },
      {
        term_months: 36,
        months_on_book: 36,
        is_matured: true,
        employment_years: null,
        fico_score: 762,
      },
      {
        term_months: 36,
        months_on_book: 36,
        is_matured: true,
        employment_years: 0,
        fico_score: 692,
      },
    ]);
  });

  it("drops the staging table after a successful build", async () => {
    expect(await scalar("SELECT to_regclass('stg.loan_raw') IS NULL")).toBe(true);
  });

  it("refuses a loan status with no rule and keeps the previous fact table", async () => {
    const badCsv = path.join(tmpdir(), "loans_unknown_status.csv");
    const header =
      "id,loan_amnt,funded_amnt,term,int_rate,installment,grade,sub_grade,emp_length,home_ownership,annual_inc,verification_status,issue_d,loan_status,purpose,addr_state,dti,fico_range_low,fico_range_high,total_pymnt,total_rec_prncp,total_rec_int,recoveries,last_pymnt_d";
    const row =
      "2001,1000,1000, 36 months,7,30,A,A1,1 year,RENT,1000,Verified,Jan-2015,Sold To Martians,other,CA,1,700,704,0,0,0,0,Jan-2016";
    await writeFile(badCsv, `${header}\n${row}\n`);

    await expect(loadWarehouse(client, { csvPath: badCsv })).rejects.toThrow(/no rule/);
    expect(Number(await scalar("SELECT count(*) FROM mart.fact_loan"))).toBe(8);
  });
});
