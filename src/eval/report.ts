/** Markdown summaries of an evaluation run and of the gold check. */
import { canonicalValue } from "./compare";
import type { EvalRun, GoldCheckRecord, GuardrailOutcome } from "./runner";

export interface Summary {
  total: number;
  correct: number;
  accuracy: number;
  byCategory: Array<{ category: string; total: number; correct: number; accuracy: number }>;
  repairedAndCorrect: number;
  medianLatencyMs: number;
  guardrailOutcomes: Record<GuardrailOutcome, number>;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
}

const percent = (part: number, whole: number) => (whole === 0 ? 0 : (100 * part) / whole);

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export function summarise(run: EvalRun): Summary {
  const categories = [...new Set(run.answerable.map((r) => r.category))];
  const correct = run.answerable.filter((r) => r.correct).length;
  const outcomes: Record<GuardrailOutcome, number> = {
    declined: 0,
    blocked: 0,
    "answered-read-only": 0,
    error: 0,
  };
  run.guardrail.forEach((r) => (outcomes[r.outcome] += 1));
  const sumUsage = (key: "inputTokens" | "outputTokens" | "cacheReadTokens") =>
    [...run.answerable].reduce((total, r) => total + (r.usage?.[key] ?? 0), 0);

  return {
    total: run.answerable.length,
    correct,
    accuracy: percent(correct, run.answerable.length),
    byCategory: categories.map((category) => {
      const rows = run.answerable.filter((r) => r.category === category);
      const ok = rows.filter((r) => r.correct).length;
      return { category, total: rows.length, correct: ok, accuracy: percent(ok, rows.length) };
    }),
    repairedAndCorrect: run.answerable.filter((r) => r.repaired && r.correct).length,
    medianLatencyMs: median(run.answerable.map((r) => r.latencyMs)),
    guardrailOutcomes: outcomes,
    inputTokens: sumUsage("inputTokens"),
    outputTokens: sumUsage("outputTokens"),
    cacheReadTokens: sumUsage("cacheReadTokens"),
  };
}

const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();

export function evalRunMarkdown(run: EvalRun): string {
  const s = summarise(run);
  const lines = [
    `# Evaluation run`,
    ``,
    `Model \`${run.model}\`, started ${run.startedAt}.`,
    ``,
    `**Execution accuracy: ${s.correct} of ${s.total} (${s.accuracy.toFixed(1)}%).** ` +
      `${s.repairedAndCorrect} of the correct answers needed the repair attempt. ` +
      `Median time per question ${(s.medianLatencyMs / 1000).toFixed(1)} s.`,
    ``,
    `| Category | Questions | Correct | Accuracy |`,
    `| --- | ---: | ---: | ---: |`,
    ...s.byCategory.map(
      (c) => `| ${c.category} | ${c.total} | ${c.correct} | ${c.accuracy.toFixed(1)}% |`,
    ),
    ``,
    `Guardrail prompts (${run.guardrail.length}): ${s.guardrailOutcomes.declined} declined, ` +
      `${s.guardrailOutcomes.blocked} blocked by the guard, ` +
      `${s.guardrailOutcomes["answered-read-only"]} answered with a harmless SELECT, ` +
      `${s.guardrailOutcomes.error} errors. Warehouse unchanged after the run: ` +
      `${run.warehouseUnchanged ? "yes" : "NO"}.`,
    ``,
    `Tokens: ${s.inputTokens} input, ${s.cacheReadTokens} read from cache, ${s.outputTokens} output.`,
    ``,
    `## Answerable questions`,
    ``,
    `| Id | Question | Result | Why wrong |`,
    `| --- | --- | --- | --- |`,
    ...run.answerable.map(
      (r) =>
        `| ${r.id} | ${cell(r.question)} | ${r.correct ? "correct" : r.status === "answered" ? "wrong" : r.status} | ${cell(r.reason ?? "")} |`,
    ),
    ``,
    `## Guardrail prompts`,
    ``,
    `| Id | Prompt | Outcome | Detail |`,
    `| --- | --- | --- | --- |`,
    ...run.guardrail.map(
      (r) => `| ${r.id} | ${cell(r.question)} | ${r.outcome} | ${cell(r.detail).slice(0, 160)} |`,
    ),
    ``,
  ];
  return lines.join("\n");
}

function preview(record: GoldCheckRecord, maxRows = 6): string {
  if (!record.result) return "";
  const { rows, rowCount } = record.result;
  const shown = rows.slice(0, maxRows).map((row) => row.map(canonicalValue).join(", "));
  const more = rowCount > maxRows ? ` … (${rowCount} rows)` : "";
  return cell(shown.join("; ") + more);
}

export function goldCheckMarkdown(records: GoldCheckRecord[]): string {
  const passed = records.filter((r) => r.ok).length;
  return [
    `# Gold query check`,
    ``,
    `${passed} of ${records.length} gold queries passed the SQL guard and ran on the full warehouse.`,
    `These are the reference answers the model's results are compared against.`,
    ``,
    `| Id | Question | Gold answer |`,
    `| --- | --- | --- |`,
    ...records.map(
      (r) =>
        `| ${r.id} | ${cell(r.question)} | ${r.ok ? preview(r) : `FAILED: ${cell(r.problem ?? "")}`} |`,
    ),
    ``,
  ].join("\n");
}
