/**
 * Question in, answer out. The flow for one question:
 *
 *   generate SQL -> guard (parse + rules) -> execute read-only -> answer
 *         ^                 | rejected            | query error
 *         +-----------------+---------------------+   (up to maxAttempts in total)
 *
 * Dependencies are passed in, so this module has no knowledge of Claude, pg or Next.js and
 * is unit-tested with fakes.
 */
import type { QueryResult } from "@/lib/db/executor";
import type { GuardResult } from "@/lib/sql/guard";
import {
  addUsage,
  NO_USAGE,
  type FailedAttempt,
  type SqlGenerator,
  type TokenUsage,
} from "@/lib/llm/generator";

export interface AttemptLog {
  sql: string;
  outcome: "ok" | "blocked" | "error";
  message?: string;
}

export type AssistantAnswer =
  | {
      status: "answered";
      sql: string;
      explanation: string;
      tables: string[];
      result: QueryResult;
      attempts: AttemptLog[];
      usage: TokenUsage;
    }
  | { status: "declined"; reason: string; attempts: AttemptLog[]; usage: TokenUsage }
  | { status: "failed"; error: string; attempts: AttemptLog[]; usage: TokenUsage };

export interface AssistantDeps {
  generator: SqlGenerator;
  guard: (sql: string) => Promise<GuardResult>;
  runQuery: (sql: string) => Promise<QueryResult>;
  /** Total tries per question, including the first. */
  maxAttempts?: number;
}

/**
 * An error from PostgreSQL about the query itself (syntax, unknown column, timeout...), as
 * opposed to the database being unreachable. Only these are sent back to the model.
 */
export function isQueryError(error: unknown): error is Error & { code: string } {
  if (!(error instanceof Error) || !("code" in error)) return false;
  const code = (error as { code: unknown }).code;
  // SQLSTATE codes are five characters; network errors use names like ECONNREFUSED.
  return typeof code === "string" && /^[0-9A-Z]{5}$/.test(code) && !code.startsWith("08");
}

export async function answerQuestion(
  question: string,
  deps: AssistantDeps,
): Promise<AssistantAnswer> {
  const maxAttempts = deps.maxAttempts ?? 2;
  const failed: FailedAttempt[] = [];
  const attempts: AttemptLog[] = [];
  let usage = NO_USAGE;

  while (attempts.length < maxAttempts) {
    const generation = await deps.generator.generate(question, failed);
    usage = addUsage(usage, generation.usage);

    if (generation.kind === "decline") {
      return { status: "declined", reason: generation.reason, attempts, usage };
    }

    const checked = await deps.guard(generation.sql);
    if (!checked.ok) {
      attempts.push({ sql: generation.sql, outcome: "blocked", message: checked.reason });
      failed.push({ ...generation, error: checked.reason });
      continue;
    }

    try {
      const result = await deps.runQuery(checked.sql);
      attempts.push({ sql: checked.sql, outcome: "ok" });
      return {
        status: "answered",
        sql: checked.sql,
        explanation: generation.explanation,
        tables: checked.tables,
        result,
        attempts,
        usage,
      };
    } catch (error) {
      if (!isQueryError(error)) throw error;
      attempts.push({ sql: checked.sql, outcome: "error", message: error.message });
      failed.push({ ...generation, sql: checked.sql, error: `PostgreSQL error: ${error.message}` });
    }
  }

  const last = attempts.at(-1);
  return {
    status: "failed",
    error: `No working query after ${attempts.length} attempts. Last problem: ${last?.message ?? "unknown"}`,
    attempts,
    usage,
  };
}
