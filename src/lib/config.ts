/**
 * Settings read from environment variables, validated once with zod.
 *
 * Config is split by concern so that a script only demands the variables it uses:
 * the data loader never needs an API key, and the UI never needs the admin connection.
 */
import { z } from "zod";

type Env = Record<string, string | undefined>;

const adminSchema = z.object({
  DATABASE_URL_ADMIN: z.string().url(),
});

const readOnlySchema = z.object({
  DATABASE_URL_READONLY: z.string().url(),
  QUERY_TIMEOUT_MS: z.coerce.number().int().min(100).max(120_000).default(8000),
  MAX_RESULT_ROWS: z.coerce.number().int().min(1).max(10_000).default(500),
});

const llmSchema = z.object({
  ANTHROPIC_API_KEY: z.string().min(1, "ANTHROPIC_API_KEY is not set. Add it to .env."),
  ANTHROPIC_MODEL: z.string().min(1).default("claude-opus-5-5"),
});

export interface AdminDbConfig {
  connectionString: string;
}

export interface ReadOnlyDbConfig {
  connectionString: string;
  queryTimeoutMs: number;
  maxResultRows: number;
}

export interface LlmConfig {
  apiKey: string;
  model: string;
}

/** Turns a zod failure into one readable line per missing or invalid variable. */
function parseOrExplain<T extends z.ZodType>(schema: T, env: Env): z.infer<T> {
  const result = schema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid configuration: ${problems}`);
  }
  return result.data;
}

export function loadAdminDbConfig(env: Env = process.env): AdminDbConfig {
  const parsed = parseOrExplain(adminSchema, env);
  return { connectionString: parsed.DATABASE_URL_ADMIN };
}

export function loadReadOnlyDbConfig(env: Env = process.env): ReadOnlyDbConfig {
  const parsed = parseOrExplain(readOnlySchema, env);
  return {
    connectionString: parsed.DATABASE_URL_READONLY,
    queryTimeoutMs: parsed.QUERY_TIMEOUT_MS,
    maxResultRows: parsed.MAX_RESULT_ROWS,
  };
}

export function loadLlmConfig(env: Env = process.env): LlmConfig {
  const parsed = parseOrExplain(llmSchema, env);
  return { apiKey: parsed.ANTHROPIC_API_KEY, model: parsed.ANTHROPIC_MODEL };
}
