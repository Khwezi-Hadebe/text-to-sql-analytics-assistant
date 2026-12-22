/**
 * The contract between the assistant and whatever writes SQL. The Claude implementation
 * is in claudeGenerator.ts; tests use a scripted fake.
 */

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export type Generation =
  | {
      kind: "query";
      /** Identifies this attempt so an error can be reported back against it. */
      callId: string;
      sql: string;
      explanation: string;
      usage: TokenUsage;
    }
  | { kind: "decline"; reason: string; usage: TokenUsage };

/** A query that was rejected by the guard or failed in the database. */
export interface FailedAttempt {
  callId: string;
  sql: string;
  explanation: string;
  error: string;
}

export interface SqlGenerator {
  /**
   * Writes SQL for `question`. `failedAttempts` lists earlier tries in this conversation,
   * oldest first, so the generator can repair its query.
   */
  generate(question: string, failedAttempts: readonly FailedAttempt[]): Promise<Generation>;
}

export const NO_USAGE: TokenUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

export function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
  };
}
