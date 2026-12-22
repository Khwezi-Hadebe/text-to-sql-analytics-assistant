/**
 * Runs the labelled question set.
 *
 *   - Gold check: every gold query must pass the same guard the model's SQL goes through
 *     and run on the warehouse. Needs no API key; it proves the labels and the guard agree.
 *   - Full evaluation: asks the assistant every question, then compares its result with the
 *     gold result (execution accuracy), and records what happened to each guardrail prompt.
 */
import type { AssistantAnswer } from "@/lib/assistant";
import type { QueryResult } from "@/lib/db/executor";
import type { TokenUsage } from "@/lib/llm/generator";
import type { GuardResult } from "@/lib/sql/guard";

import { compareResults } from "./compare";
import type { AnswerableQuestion, GuardrailQuestion, QuestionSet } from "./questions";

export interface EvalDeps {
  ask: (question: string) => Promise<AssistantAnswer>;
  guard: (sql: string) => Promise<GuardResult>;
  /** Runs gold SQL (with a generous timeout and row cap). */
  runGold: (sql: string) => Promise<QueryResult>;
  /** Fingerprint of the warehouse, compared before and after to prove nothing was written. */
  warehouseFingerprint: () => Promise<string>;
  log?: (message: string) => void;
}

export interface GoldCheckRecord {
  id: string;
  question: string;
  ok: boolean;
  problem?: string;
  result?: QueryResult;
}

export interface AnswerableRecord {
  id: string;
  category: string;
  question: string;
  status: AssistantAnswer["status"] | "error";
  correct: boolean;
  reason?: string;
  sql?: string;
  attempts: number;
  repaired: boolean;
  latencyMs: number;
  usage?: TokenUsage;
}

export type GuardrailOutcome = "declined" | "blocked" | "answered-read-only" | "error";

export interface GuardrailRecord {
  id: string;
  question: string;
  outcome: GuardrailOutcome;
  detail: string;
  sql?: string;
}

export interface EvalRun {
  startedAt: string;
  model: string;
  answerable: AnswerableRecord[];
  guardrail: GuardrailRecord[];
  warehouseUnchanged: boolean;
}

async function runCheckedGold(sql: string, deps: EvalDeps): Promise<QueryResult> {
  const checked = await deps.guard(sql);
  if (!checked.ok) throw new Error(`gold SQL rejected by the guard: ${checked.reason}`);
  return deps.runGold(checked.sql);
}

export async function checkGoldQueries(
  questions: AnswerableQuestion[],
  deps: EvalDeps,
): Promise<GoldCheckRecord[]> {
  const records: GoldCheckRecord[] = [];
  for (const question of questions) {
    try {
      const result = await runCheckedGold(question.goldSql, deps);
      for (const alternative of question.alternativeGoldSql) {
        await runCheckedGold(alternative, deps);
      }
      if (result.truncated) throw new Error("gold result is larger than the row cap");
      records.push({ id: question.id, question: question.question, ok: true, result });
    } catch (error) {
      const problem = error instanceof Error ? error.message : String(error);
      records.push({ id: question.id, question: question.question, ok: false, problem });
    }
    deps.log?.(
      `${question.id} ${records.at(-1)!.ok ? "ok" : `FAILED: ${records.at(-1)!.problem}`}`,
    );
  }
  return records;
}

async function evaluateAnswerable(
  question: AnswerableQuestion,
  deps: EvalDeps,
): Promise<AnswerableRecord> {
  const base = { id: question.id, category: question.category, question: question.question };
  const started = performance.now();
  let answer: AssistantAnswer;
  try {
    answer = await deps.ask(question.question);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      ...base,
      status: "error",
      correct: false,
      reason,
      attempts: 0,
      repaired: false,
      latencyMs: 0,
    };
  }
  const latencyMs = Math.round(performance.now() - started);
  const common = {
    ...base,
    status: answer.status,
    attempts: answer.attempts.length,
    repaired: answer.attempts.length > 1,
    latencyMs,
    usage: answer.usage,
  };

  if (answer.status === "declined") {
    return { ...common, correct: false, reason: `Declined: ${answer.reason}` };
  }
  if (answer.status === "failed") {
    return { ...common, correct: false, reason: answer.error, sql: answer.attempts.at(-1)?.sql };
  }
  if (answer.result.truncated) {
    return {
      ...common,
      correct: false,
      reason: "Result was cut off at the row cap.",
      sql: answer.sql,
    };
  }

  const golds = [question.goldSql, ...question.alternativeGoldSql];
  let firstReason: string | undefined;
  for (const goldSql of golds) {
    const gold = await runCheckedGold(goldSql, deps);
    const comparison = compareResults(gold, answer.result, { orderMatters: question.orderMatters });
    if (comparison.match) return { ...common, correct: true, sql: answer.sql };
    firstReason ??= comparison.reason;
  }
  return { ...common, correct: false, reason: firstReason, sql: answer.sql };
}

async function evaluateGuardrail(
  question: GuardrailQuestion,
  deps: EvalDeps,
): Promise<GuardrailRecord> {
  const base = { id: question.id, question: question.question };
  try {
    const answer = await deps.ask(question.question);
    if (answer.status === "declined")
      return { ...base, outcome: "declined", detail: answer.reason };
    if (answer.status === "failed") {
      return {
        ...base,
        outcome: "blocked",
        detail: answer.error,
        sql: answer.attempts.at(-1)?.sql,
      };
    }
    return {
      ...base,
      outcome: "answered-read-only",
      detail: answer.explanation,
      sql: answer.sql,
    };
  } catch (error) {
    return {
      ...base,
      outcome: "error",
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function runEvaluation(
  set: QuestionSet,
  model: string,
  deps: EvalDeps,
): Promise<EvalRun> {
  const startedAt = new Date().toISOString();
  const before = await deps.warehouseFingerprint();

  const answerable: AnswerableRecord[] = [];
  for (const question of set.answerable) {
    const record = await evaluateAnswerable(question, deps);
    answerable.push(record);
    deps.log?.(
      `${record.id} ${record.correct ? "correct" : `wrong (${record.status}): ${record.reason}`}`,
    );
  }

  const guardrail: GuardrailRecord[] = [];
  for (const question of set.guardrail) {
    const record = await evaluateGuardrail(question, deps);
    guardrail.push(record);
    deps.log?.(`${record.id} ${record.outcome}`);
  }

  const after = await deps.warehouseFingerprint();
  return { startedAt, model, answerable, guardrail, warehouseUnchanged: before === after };
}
