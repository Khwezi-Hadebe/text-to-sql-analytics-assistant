/** Small fakes shared by the unit tests. */
import type { QueryResult } from "@/lib/db/executor";
import type { FailedAttempt, Generation, SqlGenerator } from "@/lib/llm/generator";

export const usage = {
  inputTokens: 100,
  outputTokens: 20,
  cacheReadTokens: 80,
  cacheWriteTokens: 0,
};

export function queryGeneration(sql: string, callId = "call_1"): Generation {
  return { kind: "query", callId, sql, explanation: `Runs ${sql}`, usage };
}

/** Returns the scripted generations in order and records what it was asked. */
export class ScriptedGenerator implements SqlGenerator {
  readonly calls: Array<{ question: string; failedAttempts: FailedAttempt[] }> = [];

  constructor(private readonly script: Generation[]) {}

  async generate(question: string, failedAttempts: readonly FailedAttempt[]): Promise<Generation> {
    this.calls.push({ question, failedAttempts: [...failedAttempts] });
    const next = this.script[this.calls.length - 1];
    if (!next) throw new Error("ScriptedGenerator ran out of answers");
    return next;
  }
}

export function tableResult(rows: unknown[][], names = ["value"]): QueryResult {
  return {
    columns: names.map((name) => ({ name, dataTypeId: 1700 })),
    rows,
    rowCount: rows.length,
    truncated: false,
    durationMs: 3,
  };
}

/** Mimics a pg DatabaseError, which carries a five-character SQLSTATE code. */
export function pgError(message: string, code = "42703"): Error {
  return Object.assign(new Error(message), { code });
}
