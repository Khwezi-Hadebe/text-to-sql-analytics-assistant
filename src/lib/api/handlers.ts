/**
 * Request handling for the API routes, kept apart from Next.js so it can be unit-tested.
 * Each handler returns an HTTP status and a JSON body.
 */
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

import type { SchemaCatalog } from "@/lib/db/catalog";
import type { Assistant } from "@/lib/services";

import {
  QUESTION_MAX_LENGTH,
  QUESTION_MIN_LENGTH,
  type ApiError,
  type AskResponse,
  type SchemaResponse,
} from "./types";

export interface HandlerResult<T> {
  httpStatus: number;
  body: T;
}

const askBody = z.object({
  question: z
    .string({ error: "Please type a question." })
    .trim()
    .min(QUESTION_MIN_LENGTH, "Please type a question.")
    .max(QUESTION_MAX_LENGTH, `Please keep the question under ${QUESTION_MAX_LENGTH} characters.`),
});

/** Maps an unexpected failure to a status and a message that is safe to show a user. */
export function describeFailure(error: unknown): HandlerResult<ApiError> {
  const fail = (httpStatus: number, message: string) => ({
    httpStatus,
    body: { status: "error" as const, error: message },
  });
  if (error instanceof Error && error.message.startsWith("Invalid configuration")) {
    return fail(503, `The assistant is not set up yet. ${error.message}`);
  }
  if (error instanceof Anthropic.APIError) {
    return fail(
      502,
      `The Claude API returned an error (${error.status ?? "no status"}). Please try again.`,
    );
  }
  const code = (error as { code?: unknown })?.code;
  if (
    typeof code === "string" &&
    (code.startsWith("ECONN") || code.startsWith("08") || code === "28P01")
  ) {
    return fail(
      503,
      "The database is not reachable. Check that PostgreSQL is running and .env is correct.",
    );
  }
  console.error(error);
  return fail(500, "Something went wrong on the server.");
}

export async function handleAsk(
  body: unknown,
  getAssistant: () => Promise<Assistant>,
): Promise<HandlerResult<AskResponse>> {
  const parsed = askBody.safeParse(body ?? {});
  if (!parsed.success) {
    return {
      httpStatus: 400,
      body: { status: "error", error: parsed.error.issues[0]?.message ?? "Invalid request." },
    };
  }
  try {
    const assistant = await getAssistant();
    const answer = await assistant.ask(parsed.data.question);
    return { httpStatus: 200, body: { ...answer, model: assistant.model } };
  } catch (error) {
    return describeFailure(error);
  }
}

export function toSchemaResponse(catalog: SchemaCatalog): SchemaResponse {
  return {
    asOfMonth: catalog.asOfMonth,
    tables: catalog.tables.map((table) => ({
      name: table.name,
      comment: table.comment,
      columns: table.columns.map((column) => column.name),
    })),
  };
}
