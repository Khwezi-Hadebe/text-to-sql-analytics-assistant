/**
 * Application-level SQL guardrail. Runs before anything reaches the database.
 *
 * The SQL is parsed with libpg-query (PostgreSQL's own parser compiled to WebAssembly), so
 * the checks look at the real syntax tree rather than at keywords in a string. A query
 * passes only if it is:
 *   - exactly one statement, and that statement is a SELECT (CTEs allowed);
 *   - free of any nested write (e.g. `WITH x AS (DELETE ...)`), SELECT INTO or FOR UPDATE;
 *   - reading only the mart tables it was told about (no pg_catalog, no staging);
 *   - not calling server functions that sleep, read files, change settings or take locks.
 *
 * This is one of three layers. The read-only database role and the read-only transaction
 * in the executor would still stop a write that got past this check.
 */
import { parse } from "libpg-query";

export interface GuardOptions {
  /** Schema the assistant may read. Unqualified names resolve here (search_path = mart). */
  allowedSchema: string;
  /** Table names in `allowedSchema` the assistant may read. */
  allowedTables: readonly string[];
}

export type GuardResult =
  { ok: true; sql: string; tables: string[] } | { ok: false; reason: string };

/** Function name prefixes and names that have no place in an analytics query. */
const BLOCKED_FUNCTION_PREFIXES = ["pg_", "lo_", "dblink", "txid_"];
const BLOCKED_FUNCTIONS = new Set([
  "set_config",
  "current_setting",
  "query_to_xml",
  "query_to_xml_and_xmlschema",
  "query_to_xmlschema",
  "table_to_xml",
  "cursor_to_xml",
  "database_to_xml",
  "schema_to_xml",
  "nextval",
  "setval",
  "currval",
  "lastval",
  "version",
  "inet_server_addr",
  "inet_server_port",
]);

type AstNode = Record<string, unknown>;

interface Collected {
  statementKinds: Set<string>;
  tables: Array<{ schema?: string; name: string }>;
  cteNames: Set<string>;
  functions: Set<string>;
  hasSelectInto: boolean;
  hasLockingClause: boolean;
}

function stringValue(node: unknown): string | undefined {
  const value = (node as { String?: { sval?: string } })?.String?.sval;
  return typeof value === "string" ? value : undefined;
}

/** Walks the whole tree once and records everything the rules below need. */
function collect(node: unknown, found: Collected): void {
  if (Array.isArray(node)) {
    node.forEach((child) => collect(child, found));
    return;
  }
  if (node === null || typeof node !== "object") return;

  for (const [key, value] of Object.entries(node as AstNode)) {
    if (key.endsWith("Stmt")) found.statementKinds.add(key);

    if (key === "RangeVar") {
      const rangeVar = value as { schemaname?: string; relname: string };
      found.tables.push({ schema: rangeVar.schemaname, name: rangeVar.relname });
    } else if (key === "CommonTableExpr") {
      found.cteNames.add((value as { ctename: string }).ctename);
    } else if (key === "FuncCall") {
      const nameParts = ((value as { funcname?: unknown[] }).funcname ?? [])
        .map(stringValue)
        .filter((part): part is string => part !== undefined);
      const name = nameParts.at(-1);
      if (name) found.functions.add(name.toLowerCase());
      // A schema-qualified call (e.g. pg_catalog.pg_sleep) is checked by its last part.
    } else if (key === "intoClause" && value) {
      found.hasSelectInto = true;
    } else if (key === "lockingClause" && value) {
      found.hasLockingClause = true;
    }
    collect(value, found);
  }
}

const STATEMENT_LABELS: Record<string, string> = {
  InsertStmt: "INSERT",
  UpdateStmt: "UPDATE",
  DeleteStmt: "DELETE",
  MergeStmt: "MERGE",
  DropStmt: "DROP",
  TruncateStmt: "TRUNCATE",
  CreateStmt: "CREATE TABLE",
  CreateTableAsStmt: "CREATE TABLE AS",
  AlterTableStmt: "ALTER TABLE",
  GrantStmt: "GRANT",
  CopyStmt: "COPY",
  VariableSetStmt: "SET",
  ExplainStmt: "EXPLAIN",
};

/** "DeleteStmt" -> "DELETE", for messages people read. */
function statementLabel(kind: string | undefined): string {
  if (!kind) return "an empty statement";
  return STATEMENT_LABELS[kind] ?? kind.replace(/Stmt$/, "");
}

function isBlockedFunction(name: string): boolean {
  return BLOCKED_FUNCTIONS.has(name) || BLOCKED_FUNCTION_PREFIXES.some((p) => name.startsWith(p));
}

/** Removes trailing semicolons and whitespace so the query can be wrapped in a cursor. */
export function stripTrailingSemicolons(sql: string): string {
  return sql
    .trim()
    .replace(/;+\s*$/, "")
    .trim();
}

export async function checkSql(sql: string, options: GuardOptions): Promise<GuardResult> {
  const cleaned = stripTrailingSemicolons(sql);
  if (cleaned.length === 0) return { ok: false, reason: "The query is empty." };

  let tree: { stmts?: Array<{ stmt?: object }> };
  try {
    tree = await parse(cleaned);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, reason: `The SQL does not parse: ${message}` };
  }

  const statements = tree.stmts ?? [];
  if (statements.length !== 1) {
    return { ok: false, reason: "Only one SQL statement is allowed per question." };
  }
  const statement = statements[0]!.stmt ?? {};
  const topLevel = Object.keys(statement)[0];
  if (topLevel !== "SelectStmt") {
    return {
      ok: false,
      reason: `Only SELECT queries are allowed (this is ${statementLabel(topLevel)}).`,
    };
  }

  const found: Collected = {
    statementKinds: new Set(),
    tables: [],
    cteNames: new Set(),
    functions: new Set(),
    hasSelectInto: false,
    hasLockingClause: false,
  };
  collect(statement, found);

  const otherStatements = [...found.statementKinds].filter((kind) => kind !== "SelectStmt");
  if (otherStatements.length > 0) {
    const labels = otherStatements.map(statementLabel).join(", ");
    return { ok: false, reason: `A ${labels} inside the query is not allowed.` };
  }
  if (found.hasSelectInto) {
    return { ok: false, reason: "SELECT INTO creates a table and is not allowed." };
  }
  if (found.hasLockingClause) {
    return { ok: false, reason: "Row locking (FOR UPDATE / FOR SHARE) is not allowed." };
  }

  const allowed = new Set(options.allowedTables);
  const tables = new Set<string>();
  for (const table of found.tables) {
    const isCte = !table.schema && found.cteNames.has(table.name);
    if (isCte) continue;
    const inAllowedSchema = !table.schema || table.schema === options.allowedSchema;
    if (!inAllowedSchema || !allowed.has(table.name)) {
      const qualified = table.schema ? `${table.schema}.${table.name}` : table.name;
      return { ok: false, reason: `Table ${qualified} is not available to the assistant.` };
    }
    tables.add(table.name);
  }

  const blocked = [...found.functions].filter(isBlockedFunction);
  if (blocked.length > 0) {
    return { ok: false, reason: `Function ${blocked.join(", ")} is not allowed.` };
  }

  return { ok: true, sql: cleaned, tables: [...tables].sort() };
}
