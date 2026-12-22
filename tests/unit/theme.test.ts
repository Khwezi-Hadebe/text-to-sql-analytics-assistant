import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { cssVariables, theme } from "@/theme/tokens";

async function sourceFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? sourceFiles(full) : Promise.resolve([full]);
    }),
  );
  return nested.flat().filter((file) => /\.(tsx?|css)$/.test(file));
}

describe("theme tokens", () => {
  it("exposes every theme colour as a CSS variable", () => {
    const css = cssVariables();
    expect(css).toContain(`--color-accent: ${theme.accent};`);
    expect(css).toContain(`--color-text-strong: ${theme.textStrong};`);
  });

  it("keeps hex colours out of every file except tokens.ts", async () => {
    const files = (await sourceFiles("src")).filter((file) => !file.endsWith("tokens.ts"));
    const offenders: string[] = [];
    for (const file of files) {
      if (/#[0-9a-f]{6}\b/i.test(await readFile(file, "utf8"))) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });
});
