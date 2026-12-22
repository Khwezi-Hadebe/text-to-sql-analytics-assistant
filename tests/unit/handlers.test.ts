import { describe, expect, it, vi } from "vitest";

import { describeFailure, handleAsk } from "@/lib/api/handlers";
import type { Assistant } from "@/lib/services";

import { tableResult, usage } from "../helpers/fakes";

function assistantReturning(answer: Awaited<ReturnType<Assistant["ask"]>>) {
  const ask = vi.fn().mockResolvedValue(answer);
  return { ask, getAssistant: async (): Promise<Assistant> => ({ model: "claude-opus-5-5", ask }) };
}

describe("handleAsk", () => {
  it("returns the answer with the model name", async () => {
    const { ask, getAssistant } = assistantReturning({
      status: "answered",
      sql: "SELECT 1",
      explanation: "One.",
      tables: [],
      result: tableResult([[1]]),
      attempts: [{ sql: "SELECT 1", outcome: "ok" }],
      usage,
    });
    const response = await handleAsk({ question: "  How many loans?  " }, getAssistant);
    expect(response.httpStatus).toBe(200);
    expect(response.body).toMatchObject({ status: "answered", model: "claude-opus-5-5" });
    expect(ask).toHaveBeenCalledWith("How many loans?");
  });

  it.each([
    [null, /type a question/i],
    [{ question: "" }, /type a question/i],
    [{ question: "x".repeat(501) }, /under 500 characters/],
  ])("rejects a bad request body %#", async (body, message) => {
    const { ask, getAssistant } = assistantReturning({
      status: "declined",
      reason: "",
      attempts: [],
      usage,
    });
    const response = await handleAsk(body, getAssistant);
    expect(response.httpStatus).toBe(400);
    expect(response.body).toMatchObject({ status: "error", error: expect.stringMatching(message) });
    expect(ask).not.toHaveBeenCalled();
  });

  it("explains missing configuration", async () => {
    const response = await handleAsk({ question: "How many loans?" }, async () => {
      throw new Error("Invalid configuration: ANTHROPIC_API_KEY: is not set. Add it to .env.");
    });
    expect(response.httpStatus).toBe(503);
    expect(response.body).toMatchObject({ error: expect.stringMatching(/not set up yet/) });
  });
});

describe("describeFailure", () => {
  it("hides connection details when the database is down", () => {
    const error = Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:5432"), {
      code: "ECONNREFUSED",
    });
    const result = describeFailure(error);
    expect(result.httpStatus).toBe(503);
    expect(result.body.error).not.toContain("127.0.0.1");
  });

  it("does not leak unexpected error messages", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = describeFailure(new Error("secret internal detail"));
    expect(result).toEqual({
      httpStatus: 500,
      body: { status: "error", error: "Something went wrong on the server." },
    });
  });
});
