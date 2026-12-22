/**
 * Wires the real dependencies together: config -> pool -> schema catalog -> Claude.
 * Used by the API route, the `ask` CLI and the evaluation, so all three behave the same.
 *
 * Created lazily and kept on globalThis, so Next.js hot reloads in development reuse one
 * connection pool instead of opening a new one on every edit.
 */
import type { Pool } from "pg";

import { answerQuestion, type AssistantAnswer } from "@/lib/assistant";
import { loadLlmConfig, loadReadOnlyDbConfig, type ReadOnlyDbConfig } from "@/lib/config";
import { loadSchemaCatalog, type SchemaCatalog } from "@/lib/db/catalog";
import { executeReadOnly, type QueryResult } from "@/lib/db/executor";
import { createReadOnlyPool } from "@/lib/db/pool";
import { ClaudeSqlGenerator } from "@/lib/llm/claudeGenerator";
import { buildSystemPrompt } from "@/lib/llm/prompt";
import { checkSql, type GuardResult } from "@/lib/sql/guard";

export interface Services {
  config: ReadOnlyDbConfig;
  pool: Pool;
  catalog: SchemaCatalog;
  runQuery: (sql: string) => Promise<QueryResult>;
}

export interface Assistant {
  model: string;
  ask: (question: string) => Promise<AssistantAnswer>;
}

const cache = globalThis as unknown as {
  __services?: Promise<Services>;
  __assistant?: Promise<Assistant>;
};

async function createServices(): Promise<Services> {
  const config = loadReadOnlyDbConfig();
  const pool = createReadOnlyPool(config);
  const catalog = await loadSchemaCatalog(pool);
  const runQuery = (sql: string) =>
    executeReadOnly(pool, sql, { timeoutMs: config.queryTimeoutMs, maxRows: config.maxResultRows });
  return { config, pool, catalog, runQuery };
}

/** Database services only: no API key needed (used by the gold-query check). */
export function getServices(): Promise<Services> {
  cache.__services ??= createServices().catch((error) => {
    cache.__services = undefined;
    throw error;
  });
  return cache.__services;
}

/** The SQL guard, limited to the tables in the catalog. */
export function guardFor(catalog: SchemaCatalog): (sql: string) => Promise<GuardResult> {
  const allowedTables = catalog.tables.map((table) => table.name);
  return (sql) => checkSql(sql, { allowedSchema: catalog.schema, allowedTables });
}

async function createAssistant(): Promise<Assistant> {
  const services = await getServices();
  const llm = loadLlmConfig();
  const generator = new ClaudeSqlGenerator({
    apiKey: llm.apiKey,
    model: llm.model,
    systemPrompt: buildSystemPrompt(services.catalog),
  });
  const guard = guardFor(services.catalog);

  return {
    model: llm.model,
    ask: (question) => answerQuestion(question, { generator, guard, runQuery: services.runQuery }),
  };
}

export function getAssistant(): Promise<Assistant> {
  cache.__assistant ??= createAssistant().catch((error) => {
    cache.__assistant = undefined;
    throw error;
  });
  return cache.__assistant;
}

export async function closeServices(): Promise<void> {
  const services = await cache.__services?.catch(() => undefined);
  await services?.pool.end();
  cache.__services = undefined;
  cache.__assistant = undefined;
}
