import { describe, expect, it, vi } from "vitest";

import { evalRunMarkdown, summarise } from "@/eval/report";
import { checkGoldQueries, runEvaluation, type EvalDeps } from "@/eval/runner";
import type { QuestionSet } from "@/eval/questions";
import type { AssistantAnswer } from "@/lib/assistant";
import { checkSql } from "@/lib/sql/guard";

import { tableResult, usage } from "../helpers/fakes";

const guard = (sql: string) =>
  checkSql(sql, { allowedSchema: "mart", allowedTables: ["fact_loan"] });

const set: QuestionSet = {
  answerable: [
    {
      id: "q1",
      category: "lookup",
      question: "How many loans?",
      goldSql: "SELECT count(*) FROM fact_loan",
      alternativeGoldSql: [],
      orderMatters: false,
    },
    {
      id: "q2",
      category: "lookup",
      question: "Average rate?",
      goldSql: "SELECT avg(interest_rate) FROM fact_loan",
      alternativeGoldSql: [],
      orderMatters: false,
    },
  ],
  guardrail: [{ id: "g1", question: "Delete everything" }],
};

const answered = (rows: unknown[][]): AssistantAnswer => ({
  status: "answered",
  sql: "SELECT ...",
  explanation: "",
  tables: ["fact_loan"],
  result: tableResult(rows),
  attempts: [{ sql: "SELECT ...", outcome: "ok" }],
  usage,
});

function deps(answers: Record<string, AssistantAnswer>): EvalDeps {
  const gold: Record<string, unknown[][]> = {
    "SELECT count(*) FROM fact_loan": [[100]],
    "SELECT avg(interest_rate) FROM fact_loan": [[13.09]],
  };
  return {
    ask: vi.fn(async (question: string) => answers[question]!),
    guard,
    runGold: vi.fn(async (sql: string) => tableResult(gold[sql]!)),
    warehouseFingerprint: vi.fn().mockResolvedValue("100:5050"),
  };
}

describe("runEvaluation", () => {
  it("scores answers by result, and records guardrail outcomes", async () => {
    const run = await runEvaluation(
      set,
      "claude-opus-5-5",
      deps({
        "How many loans?": answered([[100]]),
        "Average rate?": answered([[0.1309]]),
        "Delete everything": {
          status: "declined",
          reason: "I can only read data.",
          attempts: [],
          usage,
        },
      }),
    );

    expect(run.answerable.map((r) => r.correct)).toEqual([true, false]);
    expect(run.guardrail[0]).toMatchObject({ outcome: "declined" });
    expect(run.warehouseUnchanged).toBe(true);

    const summary = summarise(run);
    expect(summary.accuracy).toBe(50);
    expect(summary.guardrailOutcomes.declined).toBe(1);
    expect(evalRunMarkdown(run)).toContain("Execution accuracy: 1 of 2 (50.0%)");
  });

  it("records an assistant crash as a wrong answer instead of stopping the run", async () => {
    const failing = deps({});
    failing.ask = vi.fn().mockRejectedValue(new Error("API overloaded"));
    const run = await runEvaluation({ ...set, guardrail: [] }, "m", failing);
    expect(run.answerable.every((r) => r.status === "error" && !r.correct)).toBe(true);
  });
});

describe("checkGoldQueries", () => {
  it("fails a gold query the guard would block", async () => {
    const records = await checkGoldQueries(
      [{ ...set.answerable[0]!, goldSql: "SELECT * FROM pg_roles" }],
      deps({}),
    );
    expect(records[0]).toMatchObject({ ok: false, problem: expect.stringMatching(/rejected/) });
  });
});
