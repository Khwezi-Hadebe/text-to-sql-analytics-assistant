/** Shapes sent between the browser and the API. Type-only, so safe to import in the client. */
import type { AssistantAnswer } from "@/lib/assistant";

export const QUESTION_MIN_LENGTH = 3;
export const QUESTION_MAX_LENGTH = 500;

export interface AskRequest {
  question: string;
}

export type AskResponse = (AssistantAnswer & { model: string }) | ApiError;

export interface ApiError {
  status: "error";
  error: string;
}

export interface SchemaResponse {
  asOfMonth: string | null;
  tables: Array<{ name: string; comment: string | null; columns: string[] }>;
}
