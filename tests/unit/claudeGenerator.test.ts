import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";

import {
  buildMessages,
  ClaudeSqlGenerator,
  DECLINE_TOOL,
  RUN_QUERY_TOOL,
} from "@/lib/llm/claudeGenerator";
import { buildSystemPrompt } from "@/lib/llm/prompt";

const systemPrompt = buildSystemPrompt({
  schema: "mart",
  asOfMonth: "2019-03",
  tables: [
    {
      name: "fact_loan",
      comment: "One row per loan.",
      columns: [{ name: "grade", type: "character(1)", comment: "A to G", values: ["A", "B"] }],
    },
  ],
});

function fakeClient(content: unknown[]) {
  const create = vi.fn().mockResolvedValue({
    content,
    stop_reason: "tool_use",
    usage: {
      input_tokens: 50,
      output_tokens: 30,
      cache_read_input_tokens: 900,
      cache_creation_input_tokens: 0,
    },
  });
  return { client: { messages: { create } } as unknown as Pick<Anthropic, "messages">, create };
}

function generatorWith(content: unknown[]) {
  const { client, create } = fakeClient(content);
  const generator = new ClaudeSqlGenerator({
    apiKey: "test",
    model: "claude-opus-5-5",
    systemPrompt,
    client,
  });
  return { generator, create };
}

describe("ClaudeSqlGenerator", () => {
  it("forces a tool call and caches the schema block", async () => {
    const { generator, create } = generatorWith([
      {
        type: "tool_use",
        id: "toolu_1",
        name: RUN_QUERY_TOOL,
        input: { sql: "SELECT 1", explanation: "x" },
      },
    ]);
    await generator.generate("How many loans?", []);

    const request = create.mock.calls[0]![0];
    expect(request.model).toBe("claude-opus-5-5");
    expect(request.tool_choice).toEqual({ type: "any", disable_parallel_tool_use: true });
    expect(request.tools.map((t: { name: string }) => t.name)).toEqual([
      RUN_QUERY_TOOL,
      DECLINE_TOOL,
    ]);
    expect(request.system[1].cache_control).toEqual({ type: "ephemeral" });
    expect(request.system[1].text).toContain("TABLE mart.fact_loan");
    expect(request.messages).toEqual([{ role: "user", content: "How many loans?" }]);
  });

  it("returns the SQL, explanation and token usage", async () => {
    const { generator } = generatorWith([
      { type: "text", text: "Let me count." },
      {
        type: "tool_use",
        id: "toolu_1",
        name: RUN_QUERY_TOOL,
        input: { sql: "SELECT count(*) FROM fact_loan", explanation: "Counts every loan." },
      },
    ]);
    await expect(generator.generate("How many loans?", [])).resolves.toEqual({
      kind: "query",
      callId: "toolu_1",
      sql: "SELECT count(*) FROM fact_loan",
      explanation: "Counts every loan.",
      usage: { inputTokens: 50, outputTokens: 30, cacheReadTokens: 900, cacheWriteTokens: 0 },
    });
  });

  it("returns a decline", async () => {
    const { generator } = generatorWith([
      { type: "tool_use", id: "toolu_2", name: DECLINE_TOOL, input: { reason: "Out of scope." } },
    ]);
    await expect(generator.generate("Tell me a joke", [])).resolves.toMatchObject({
      kind: "decline",
      reason: "Out of scope.",
    });
  });

  it("fails clearly when the model does not call a tool", async () => {
    const { generator } = generatorWith([{ type: "text", text: "Hello" }]);
    await expect(generator.generate("Hi", [])).rejects.toThrow(/did not call a tool/);
  });

  it("rejects tool input that does not match the schema", async () => {
    const { generator } = generatorWith([
      { type: "tool_use", id: "toolu_3", name: RUN_QUERY_TOOL, input: { query: "SELECT 1" } },
    ]);
    await expect(generator.generate("x", [])).rejects.toThrow();
  });
});

describe("buildMessages", () => {
  it("replays each failed attempt as a tool call and an error result", () => {
    const messages = buildMessages("Default rate by grade?", [
      {
        callId: "toolu_9",
        sql: "SELECT bad",
        explanation: "e",
        error: "column bad does not exist",
      },
    ]);
    expect(messages).toHaveLength(3);
    expect(messages[1]).toEqual({
      role: "assistant",
      content: [
        {
          type: "tool_use",
          id: "toolu_9",
          name: RUN_QUERY_TOOL,
          input: { sql: "SELECT bad", explanation: "e" },
        },
      ],
    });
    expect(messages[2]).toMatchObject({
      role: "user",
      content: [{ type: "tool_result", tool_use_id: "toolu_9", is_error: true }],
    });
  });
});

describe("system prompt", () => {
  it("includes the business definitions, the as-of month and categorical values", () => {
    expect(systemPrompt.instructions).toContain(
      "Default rate: defaulted loans divided by resolved loans",
    );
    expect(systemPrompt.schema).toContain("The data runs to 2019-03.");
    expect(systemPrompt.schema).toContain("grade character(1) -- A to G values: A, B");
  });
});
