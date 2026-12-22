import { describe, expect, it } from "vitest";

import { canonicalValue, compareResults } from "@/eval/compare";

const unordered = { orderMatters: false };
const ordered = { orderMatters: true };

describe("canonicalValue", () => {
  it("rounds numbers to 2 decimals and treats numeric strings as numbers", () => {
    expect(canonicalValue(20.004)).toBe("20");
    expect(canonicalValue(19.9951)).toBe("20");
    expect(canonicalValue("20.00")).toBe("20");
    expect(canonicalValue(-0.001)).toBe("0");
  });

  it("keeps text, nulls and booleans distinct", () => {
    expect(canonicalValue(" A ")).toBe("A");
    expect(canonicalValue(null)).toBe("NULL");
    expect(canonicalValue(true)).toBe("true");
  });
});

describe("compareResults", () => {
  const gold = {
    rows: [
      ["A", 5.5],
      ["B", 11.4],
    ],
  };

  it("matches identical results", () => {
    expect(compareResults(gold, gold, unordered)).toEqual({ match: true });
  });

  it("ignores column order, column names and row order", () => {
    const predicted = {
      rows: [
        [11.4, "B"],
        [5.5, "A"],
      ],
    };
    expect(compareResults(gold, predicted, unordered).match).toBe(true);
  });

  it("allows extra predicted columns", () => {
    const predicted = {
      rows: [
        ["A", 1000, 5.5],
        ["B", 2000, 11.4],
      ],
    };
    expect(compareResults(gold, predicted, unordered).match).toBe(true);
  });

  it("tolerates unrounded predicted numbers", () => {
    const predicted = {
      rows: [
        ["A", 5.4999],
        ["B", 11.40321],
      ],
    };
    expect(compareResults(gold, predicted, unordered).match).toBe(true);
  });

  it("rejects a percentage given as a fraction", () => {
    const predicted = {
      rows: [
        ["A", 0.055],
        ["B", 0.114],
      ],
    };
    expect(compareResults(gold, predicted, unordered)).toMatchObject({ match: false });
  });

  it("rejects a different row count", () => {
    expect(compareResults(gold, { rows: [["A", 5.5]] }, unordered).reason).toMatch(
      /Expected 2 rows, got 1/,
    );
  });

  it("rejects values that are right per column but paired wrongly", () => {
    const predicted = {
      rows: [
        ["A", 11.4],
        ["B", 5.5],
      ],
    };
    expect(compareResults(gold, predicted, unordered)).toMatchObject({
      match: false,
      reason: expect.stringMatching(/not row by row/),
    });
  });

  it("checks row order only when asked to", () => {
    const reversed = { rows: [...gold.rows].reverse() };
    expect(compareResults(gold, reversed, unordered).match).toBe(true);
    expect(compareResults(gold, reversed, ordered).match).toBe(false);
  });

  it("finds the right pairing when two columns hold the same values", () => {
    const twin = {
      rows: [
        [1, 1, "x"],
        [2, 2, "y"],
      ],
    };
    expect(compareResults(twin, twin, ordered).match).toBe(true);
  });

  it("treats two empty results as equal", () => {
    expect(compareResults({ rows: [] }, { rows: [] }, unordered).match).toBe(true);
  });
});
