import { describe, expect, it, vi } from "vitest";

import { answerQuestion, isQueryError } from "@/lib/assistant";
import { checkSql } from "@/lib/sql/guard";

import { pgError, queryGeneration, ScriptedGenerator, tableResult, usage } from "../helpers/fakes";

const guard = (sql: string) =>
  checkSql(sql, { allowedSchema: "mart", allowedTables: ["fact_loan", "dim_loan_status"] });

describe("answerQuestion", () => {
  it("answers on the first try", async () => {
    const generator = new ScriptedGenerator([queryGeneration("SELECT count(*) FROM fact_loan;")]);
    const runQuery = vi.fn().mockResolvedValue(tableResult([[2260668]]));

    const answer = await answerQuestion("How many loans?", { generator, guard, runQuery });

    expect(answer.status).toBe("answered");
    if (answer.status !== "answered") return;
    expect(answer.sql).toBe("SELECT count(*) FROM fact_loan");
    expect(answer.tables).toEqual(["fact_loan"]);
    expect(answer.result.rows).toEqual([[2260668]]);
    expect(runQuery).toHaveBeenCalledWith("SELECT count(*) FROM fact_loan");
  });

  it("never runs a blocked query and lets the model repair it", async () => {
    const generator = new ScriptedGenerator([
      queryGeneration("DELETE FROM fact_loan", "call_1"),
      queryGeneration("SELECT count(*) FROM fact_loan", "call_2"),
    ]);
    const runQuery = vi.fn().mockResolvedValue(tableResult([[1]]));

    const answer = await answerQuestion("How many loans?", { generator, guard, runQuery });

    expect(answer.status).toBe("answered");
    expect(runQuery).toHaveBeenCalledTimes(1);
    expect(runQuery).toHaveBeenCalledWith("SELECT count(*) FROM fact_loan");
    expect(generator.calls[1]!.failedAttempts).toEqual([
      expect.objectContaining({ callId: "call_1", error: expect.stringMatching(/Only SELECT/) }),
    ]);
    expect(answer.attempts.map((a) => a.outcome)).toEqual(["blocked", "ok"]);
  });

  it("sends a PostgreSQL error back to the model for one repair", async () => {
    const generator = new ScriptedGenerator([
      queryGeneration("SELECT nonexistent FROM fact_loan", "call_1"),
      queryGeneration("SELECT grade FROM fact_loan", "call_2"),
    ]);
    const runQuery = vi
      .fn()
      .mockRejectedValueOnce(pgError('column "nonexistent" does not exist'))
      .mockResolvedValueOnce(tableResult([["A"]], ["grade"]));

    const answer = await answerQuestion("Grades?", { generator, guard, runQuery });

    expect(answer.status).toBe("answered");
    expect(generator.calls[1]!.failedAttempts[0]!.error).toBe(
      'PostgreSQL error: column "nonexistent" does not exist',
    );
    expect(answer.usage.inputTokens).toBe(usage.inputTokens * 2);
  });

  it("gives up after the maximum number of attempts", async () => {
    const generator = new ScriptedGenerator([
      queryGeneration("SELECT * FROM pg_roles", "call_1"),
      queryGeneration("SELECT * FROM pg_authid", "call_2"),
    ]);
    const runQuery = vi.fn();

    const answer = await answerQuestion("Who are the users?", { generator, guard, runQuery });

    expect(answer.status).toBe("failed");
    if (answer.status !== "failed") return;
    expect(answer.error).toMatch(/after 2 attempts.*pg_authid is not available/);
    expect(runQuery).not.toHaveBeenCalled();
  });

  it("passes a decline straight through", async () => {
    const generator = new ScriptedGenerator([
      { kind: "decline", reason: "That is not about the loan book.", usage },
    ]);
    const answer = await answerQuestion("What is the weather?", {
      generator,
      guard,
      runQuery: vi.fn(),
    });
    expect(answer).toMatchObject({
      status: "declined",
      reason: "That is not about the loan book.",
    });
  });

  it("does not hide infrastructure errors from the caller", async () => {
    const generator = new ScriptedGenerator([queryGeneration("SELECT 1")]);
    const runQuery = vi.fn().mockRejectedValue(pgError("connect ECONNREFUSED", "ECONNREFUSED"));
    await expect(answerQuestion("x", { generator, guard, runQuery })).rejects.toThrow(
      /ECONNREFUSED/,
    );
  });
});

describe("isQueryError", () => {
  it("accepts SQLSTATE errors about the query", () => {
    expect(isQueryError(pgError("syntax error", "42601"))).toBe(true);
    expect(isQueryError(pgError("canceling statement due to statement timeout", "57014"))).toBe(
      true,
    );
  });

  it("rejects connection problems and plain errors", () => {
    expect(isQueryError(pgError("connection failure", "08006"))).toBe(false);
    expect(isQueryError(pgError("refused", "ECONNREFUSED"))).toBe(false);
    expect(isQueryError(new Error("boom"))).toBe(false);
  });
});
