import { describe, expect, it } from "vitest";

import { loadAdminDbConfig, loadLlmConfig, loadReadOnlyDbConfig } from "@/lib/config";

describe("config", () => {
  it("applies defaults for the read-only limits", () => {
    const config = loadReadOnlyDbConfig({
      DATABASE_URL_READONLY: "postgres://analytics_reader:x@localhost:5432/db",
    });
    expect(config).toEqual({
      connectionString: "postgres://analytics_reader:x@localhost:5432/db",
      queryTimeoutMs: 8000,
      maxResultRows: 500,
    });
  });

  it("coerces numeric limits from strings", () => {
    const config = loadReadOnlyDbConfig({
      DATABASE_URL_READONLY: "postgres://localhost/db",
      QUERY_TIMEOUT_MS: "2500",
      MAX_RESULT_ROWS: "50",
    });
    expect(config.queryTimeoutMs).toBe(2500);
    expect(config.maxResultRows).toBe(50);
  });

  it("rejects an out-of-range row limit", () => {
    expect(() =>
      loadReadOnlyDbConfig({
        DATABASE_URL_READONLY: "postgres://localhost/db",
        MAX_RESULT_ROWS: "0",
      }),
    ).toThrow(/MAX_RESULT_ROWS/);
  });

  it("explains a missing API key", () => {
    expect(() => loadLlmConfig({ ANTHROPIC_API_KEY: "" })).toThrow(/ANTHROPIC_API_KEY: is not set/);
  });

  it("defaults the model to the latest Claude Opus", () => {
    expect(loadLlmConfig({ ANTHROPIC_API_KEY: "sk-test" }).model).toBe("claude-opus-5-5");
  });

  it("requires an admin connection string for the loader", () => {
    expect(() => loadAdminDbConfig({})).toThrow(/DATABASE_URL_ADMIN/);
  });
});
