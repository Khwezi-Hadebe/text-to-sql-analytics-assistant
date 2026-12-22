/**
 * SQL generation with the Claude Messages API.
 *
 * Claude must answer by calling one of two tools, so the output is always structured:
 * run_sql_query {sql, explanation} or decline_question {reason}. A failed query is sent
 * back as an error tool_result, which is how the model gets one chance to repair it.
 */
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

import type { FailedAttempt, Generation, SqlGenerator, TokenUsage } from "./generator";
import type { SystemPrompt } from "./prompt";

export const RUN_QUERY_TOOL = "run_sql_query";
export const DECLINE_TOOL = "decline_question";

const TOOLS: Anthropic.Tool[] = [
  {
    name: RUN_QUERY_TOOL,
    description:
      "Run one read-only PostgreSQL SELECT against the loan warehouse. The result is shown to the user as a table.",
    input_schema: {
      type: "object",
      properties: {
        sql: { type: "string", description: "A single PostgreSQL SELECT statement." },
        explanation: {
          type: "string",
          description:
            "One or two plain sentences for a business user: what the query measures and any assumption made.",
        },
      },
      required: ["sql", "explanation"],
      additionalProperties: false,
    },
  },
  {
    name: DECLINE_TOOL,
    description:
      "Decline a question that is out of scope, asks to change data, or cannot be answered from the tables.",
    input_schema: {
      type: "object",
      properties: {
        reason: { type: "string", description: "A short, polite reason for the user." },
      },
      required: ["reason"],
      additionalProperties: false,
    },
  },
];

const queryInput = z.object({ sql: z.string().min(1), explanation: z.string().default("") });
const declineInput = z.object({ reason: z.string().min(1) });

export interface ClaudeGeneratorOptions {
  apiKey: string;
  model: string;
  systemPrompt: SystemPrompt;
  maxTokens?: number;
  /** Injected in tests; defaults to a real client. */
  client?: Pick<Anthropic, "messages">;
}

function toUsage(usage: Anthropic.Usage): TokenUsage {
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
  };
}

/** Rebuilds the conversation: the question, then each failed tool call and its error. */
export function buildMessages(
  question: string,
  failedAttempts: readonly FailedAttempt[],
): Anthropic.MessageParam[] {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];
  for (const attempt of failedAttempts) {
    messages.push({
      role: "assistant",
      content: [
        {
          type: "tool_use",
          id: attempt.callId,
          name: RUN_QUERY_TOOL,
          input: { sql: attempt.sql, explanation: attempt.explanation },
        },
      ],
    });
    messages.push({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: attempt.callId,
          is_error: true,
          content: `The query was not run: ${attempt.error}\nFix it and call ${RUN_QUERY_TOOL} again.`,
        },
      ],
    });
  }
  return messages;
}

export class ClaudeSqlGenerator implements SqlGenerator {
  private readonly client: Pick<Anthropic, "messages">;

  constructor(private readonly options: ClaudeGeneratorOptions) {
    this.client = options.client ?? new Anthropic({ apiKey: options.apiKey, maxRetries: 3 });
  }

  async generate(question: string, failedAttempts: readonly FailedAttempt[]): Promise<Generation> {
    const response = await this.client.messages.create({
      model: this.options.model,
      max_tokens: this.options.maxTokens ?? 2048,
      system: [
        { type: "text", text: this.options.systemPrompt.instructions },
        // The schema is the large, unchanging part of the prompt: cache it.
        {
          type: "text",
          text: this.options.systemPrompt.schema,
          cache_control: { type: "ephemeral" },
        },
      ],
      tools: TOOLS,
      tool_choice: { type: "any", disable_parallel_tool_use: true },
      messages: buildMessages(question, failedAttempts),
    });

    const usage = toUsage(response.usage);
    const toolUse = response.content.find(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
    );
    if (!toolUse) {
      throw new Error(`Claude did not call a tool (stop reason: ${response.stop_reason}).`);
    }

    if (toolUse.name === DECLINE_TOOL) {
      return { kind: "decline", reason: declineInput.parse(toolUse.input).reason, usage };
    }
    const input = queryInput.parse(toolUse.input);
    return {
      kind: "query",
      callId: toolUse.id,
      sql: input.sql,
      explanation: input.explanation,
      usage,
    };
  }
}
