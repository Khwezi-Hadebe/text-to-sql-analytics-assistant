import { describe, expect, it } from "vitest";

import { chartPoints, formatCell, humaniseColumnName, isNumericType } from "@/lib/format";

describe("formatCell", () => {
  it("formats numbers with separators and at most 2 decimals", () => {
    expect(formatCell(2260668)).toBe("2,260,668");
    expect(formatCell(13.0912)).toBe("13.09");
  });

  it("leaves years alone", () => {
    expect(formatCell(2015, "issue_year")).toBe("2015");
    expect(formatCell(2015, "loans")).toBe("2,015");
  });

  it("shows nulls and booleans plainly", () => {
    expect(formatCell(null)).toBe("–");
    expect(formatCell(true)).toBe("yes");
  });
});

describe("humaniseColumnName", () => {
  it("turns snake_case into a heading", () => {
    expect(humaniseColumnName("default_rate_pct")).toBe("Default rate pct");
  });
});

describe("chartPoints", () => {
  const columns = [
    { name: "grade", dataTypeId: 1042 },
    { name: "default_rate", dataTypeId: 1700 },
  ];

  it("charts a label and a number", () => {
    expect(
      chartPoints(columns, [
        ["A", 6.04],
        ["B", 13.4],
      ]),
    ).toEqual([
      { label: "A", value: 6.04 },
      { label: "B", value: 13.4 },
    ]);
  });

  it("skips results that do not suit a bar chart", () => {
    expect(chartPoints(columns, [["A", 6.04]])).toBeNull();
    expect(chartPoints([...columns, { name: "x", dataTypeId: 23 }], [[1, 2, 3]])).toBeNull();
    expect(
      chartPoints(
        [columns[0]!, { name: "name", dataTypeId: 25 }],
        [
          ["A", "x"],
          ["B", "y"],
        ],
      ),
    ).toBeNull();
  });

  it("recognises numeric PostgreSQL types", () => {
    expect(isNumericType(20)).toBe(true);
    expect(isNumericType(25)).toBe(false);
  });
});
