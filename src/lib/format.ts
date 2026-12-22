/** Display helpers for query results. Pure functions, shared by the table and the chart. */

/** PostgreSQL type OIDs that hold numbers: int2, int4, int8, float4, float8, numeric. */
const NUMERIC_TYPE_IDS = new Set([20, 21, 23, 700, 701, 1700]);

export function isNumericType(dataTypeId: number): boolean {
  return NUMERIC_TYPE_IDS.has(dataTypeId);
}

const numberFormat = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });

/** Years (e.g. issue_year 2015) read better without a thousands separator. */
function looksLikeYear(columnName: string, value: number): boolean {
  return (
    /year|vintage/i.test(columnName) && Number.isInteger(value) && value >= 1900 && value <= 2100
  );
}

export function formatCell(value: unknown, columnName = ""): string {
  if (value === null || value === undefined) return "–";
  if (typeof value === "number") {
    return looksLikeYear(columnName, value) ? String(value) : numberFormat.format(value);
  }
  if (typeof value === "boolean") return value ? "yes" : "no";
  return String(value);
}

/** snake_case column names to "Sentence case" headings. */
export function humaniseColumnName(name: string): string {
  const words = name.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export interface ChartPoint {
  label: string;
  value: number;
}

/**
 * A simple bar chart fits when the result is one label column and one numeric column with
 * a handful of rows. Returns null otherwise.
 */
export function chartPoints(
  columns: Array<{ name: string; dataTypeId: number }>,
  rows: unknown[][],
): ChartPoint[] | null {
  if (columns.length !== 2 || rows.length < 2 || rows.length > 24) return null;
  if (!isNumericType(columns[1]!.dataTypeId)) return null;
  const points = rows.map((row) => ({
    label: formatCell(row[0], columns[0]!.name),
    value: typeof row[1] === "number" ? row[1] : Number.NaN,
  }));
  return points.every((point) => Number.isFinite(point.value) && point.value >= 0) ? points : null;
}
