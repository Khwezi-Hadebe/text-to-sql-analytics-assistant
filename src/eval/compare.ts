/**
 * Execution accuracy: does the generated query return the same answer as the gold query?
 *
 * The SQL text is never compared, only the results. The rules, chosen to be fair without
 * being loose:
 *   - Same number of rows.
 *   - Every gold column must match a different predicted column, value for value, row for
 *     row. Column names and column order are ignored, and extra predicted columns are
 *     allowed (a model that adds a loan count next to a default rate is not wrong).
 *   - Row order only matters when the question asks for an order.
 *   - Numbers are compared after rounding to 2 decimal places, because the prompt asks for
 *     2-decimal rounding and the gold queries round the same way.
 */

export interface ComparableResult {
  rows: unknown[][];
}

export interface CompareOptions {
  orderMatters: boolean;
}

export interface Comparison {
  match: boolean;
  reason?: string;
}

/** A stable string for one cell, so values can be compared and sorted. */
export function canonicalValue(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") {
    const rounded = Math.round(value * 100) / 100;
    return Object.is(rounded, -0) ? "0" : String(rounded);
  }
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "string") {
    const trimmed = value.trim();
    // Numbers that arrive as strings (e.g. from JSON) compare as numbers.
    return /^-?\d+(\.\d+)?$/.test(trimmed) ? canonicalValue(Number(trimmed)) : trimmed;
  }
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return JSON.stringify(value);
}

function column(rows: string[][], index: number): string[] {
  return rows.map((row) => row[index]!);
}

function sameMultiset(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((value, i) => value === sortedB[i]);
}

function rowsMatch(
  gold: string[][],
  predicted: string[][],
  mapping: number[],
  orderMatters: boolean,
): boolean {
  const key = (row: string[]) => JSON.stringify(row);
  const goldKeys = gold.map(key);
  const predictedKeys = predicted.map((row) => key(mapping.map((index) => row[index]!)));
  if (orderMatters) return goldKeys.every((k, i) => k === predictedKeys[i]);
  return sameMultiset(goldKeys, predictedKeys);
}

export function compareResults(
  gold: ComparableResult,
  predicted: ComparableResult,
  options: CompareOptions,
): Comparison {
  const goldRows = gold.rows.map((row) => row.map(canonicalValue));
  const predictedRows = predicted.rows.map((row) => row.map(canonicalValue));

  if (goldRows.length !== predictedRows.length) {
    return {
      match: false,
      reason: `Expected ${goldRows.length} rows, got ${predictedRows.length}.`,
    };
  }
  const goldWidth = gold.rows[0]?.length ?? 0;
  const predictedWidth = predicted.rows[0]?.length ?? 0;
  if (goldRows.length === 0) return { match: true };
  if (predictedWidth < goldWidth) {
    return {
      match: false,
      reason: `Expected at least ${goldWidth} columns, got ${predictedWidth}.`,
    };
  }

  // For each gold column, the predicted columns holding the same values (in any row order).
  const candidates = Array.from({ length: goldWidth }, (_, g) =>
    Array.from({ length: predictedWidth }, (_, p) => p).filter((p) =>
      sameMultiset(column(goldRows, g), column(predictedRows, p)),
    ),
  );
  const unmatched = candidates.findIndex((list) => list.length === 0);
  if (unmatched !== -1) {
    return { match: false, reason: `No predicted column matches gold column ${unmatched + 1}.` };
  }

  // Try each one-to-one assignment of gold columns to predicted columns (tiny in practice).
  const search = (g: number, mapping: number[]): boolean => {
    if (g === goldWidth) return rowsMatch(goldRows, predictedRows, mapping, options.orderMatters);
    return candidates[g]!.some((p) => !mapping.includes(p) && search(g + 1, [...mapping, p]));
  };
  return search(0, [])
    ? { match: true }
    : {
        match: false,
        reason: options.orderMatters
          ? "Values match column by column, but the rows are paired or ordered differently."
          : "Values match column by column, but not row by row.",
      };
}
