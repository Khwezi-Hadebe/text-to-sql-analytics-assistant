/**
 * Describes the mart schema to the model. Everything comes from PostgreSQL itself: table
 * and column names, types, the COMMENTs written in sql/warehouse, and (from pg_stats) the
 * values of low-cardinality text columns, so the model writes `purpose = 'credit_card'`
 * rather than guessing `'Credit Card'`.
 */
import type { Pool } from "pg";

export interface ColumnInfo {
  name: string;
  type: string;
  comment: string | null;
  /** Known values for short categorical text columns, from pg_stats. */
  values: string[] | null;
}

export interface TableInfo {
  name: string;
  comment: string | null;
  columns: ColumnInfo[];
}

export interface SchemaCatalog {
  schema: string;
  tables: TableInfo[];
  asOfMonth: string | null;
}

const MAX_LISTED_VALUES = 15;

const COLUMNS_SQL = `
  SELECT c.relname AS table_name,
         obj_description(c.oid, 'pg_class') AS table_comment,
         a.attname AS column_name,
         format_type(a.atttypid, a.atttypmod) AS column_type,
         col_description(c.oid, a.attnum) AS column_comment
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
  WHERE n.nspname = $1 AND c.relkind IN ('r', 'v', 'm')
  ORDER BY c.relname, a.attnum`;

// most_common_vals is anyarray; casting through text gives a readable Postgres array literal.
const CATEGORY_VALUES_SQL = `
  SELECT tablename AS table_name, attname AS column_name,
         most_common_vals::text::text[] AS vals
  FROM pg_stats
  WHERE schemaname = $1
    AND n_distinct BETWEEN 1 AND ${MAX_LISTED_VALUES}
    AND most_common_vals IS NOT NULL`;

interface ColumnRow {
  table_name: string;
  table_comment: string | null;
  column_name: string;
  column_type: string;
  column_comment: string | null;
}

export async function loadSchemaCatalog(pool: Pool, schema = "mart"): Promise<SchemaCatalog> {
  const [columns, categories, snapshot] = await Promise.all([
    pool.query<ColumnRow>(COLUMNS_SQL, [schema]),
    pool.query<{ table_name: string; column_name: string; vals: string[] }>(CATEGORY_VALUES_SQL, [
      schema,
    ]),
    pool
      .query<{ as_of: string }>(
        `SELECT to_char(as_of_month, 'YYYY-MM') AS as_of FROM ${schema}.portfolio_snapshot`,
      )
      .catch(() => ({ rows: [] as Array<{ as_of: string }> })),
  ]);

  const valuesByColumn = new Map(
    categories.rows.map((row) => [`${row.table_name}.${row.column_name}`, row.vals]),
  );
  const tables = new Map<string, TableInfo>();
  for (const row of columns.rows) {
    let table = tables.get(row.table_name);
    if (!table) {
      table = { name: row.table_name, comment: row.table_comment, columns: [] };
      tables.set(row.table_name, table);
    }
    const isText = row.column_type === "text" || row.column_type.startsWith("character");
    const values = isText ? valuesByColumn.get(`${row.table_name}.${row.column_name}`) : undefined;
    table.columns.push({
      name: row.column_name,
      type: row.column_type,
      comment: row.column_comment,
      values: values ? [...values].sort() : null,
    });
  }

  return { schema, tables: [...tables.values()], asOfMonth: snapshot.rows[0]?.as_of ?? null };
}

/** Compact, DDL-like text for the prompt: one line per column with its comment. */
export function formatCatalog(catalog: SchemaCatalog): string {
  return catalog.tables
    .map((table) => {
      const header = `TABLE ${catalog.schema}.${table.name}${table.comment ? ` -- ${table.comment}` : ""}`;
      const lines = table.columns.map((column) => {
        const notes = [column.comment, column.values ? `values: ${column.values.join(", ")}` : null]
          .filter(Boolean)
          .join(" ");
        return `  ${column.name} ${column.type}${notes ? ` -- ${notes}` : ""}`;
      });
      return [header, ...lines].join("\n");
    })
    .join("\n\n");
}
