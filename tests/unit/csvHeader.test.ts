import { describe, expect, it } from "vitest";

import { copyStatement, parseHeader, stagingTableDdl } from "@/warehouse/csvHeader";
import { REQUIRED_COLUMNS } from "@/warehouse/dataset";

const validHeader = [...REQUIRED_COLUMNS, "member_id"].join(",");

describe("CSV header", () => {
  it("accepts a header with every required column, in any order", () => {
    const shuffled = [...REQUIRED_COLUMNS].reverse().join(",");
    expect(parseHeader(shuffled)).toHaveLength(REQUIRED_COLUMNS.length);
  });

  it("names the missing columns", () => {
    const header = REQUIRED_COLUMNS.filter((c) => c !== "grade" && c !== "dti").join(",");
    expect(() => parseHeader(header)).toThrow("missing required columns: grade, dti");
  });

  it("rejects names that are not plain identifiers", () => {
    expect(() => parseHeader(`${validHeader},"bad name"; DROP TABLE x`)).toThrow(
      /Unexpected column names/,
    );
  });

  it("builds a text-only staging table and a matching COPY", () => {
    const columns = parseHeader(validHeader);
    expect(stagingTableDdl(columns)).toContain('"member_id" text');
    expect(copyStatement(columns)).toMatch(
      /^COPY stg\.loan_raw \("id", .*"member_id"\) FROM STDIN/,
    );
  });
});
