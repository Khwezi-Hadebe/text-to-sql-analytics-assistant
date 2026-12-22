/**
 * `make eval` / `make eval-gold`: run the labelled question set.
 *
 *   npx tsx scripts/eval.ts --gold-only        check every gold query (no API key needed)
 *   npx tsx scripts/eval.ts                    full run against Claude
 *   npx tsx scripts/eval.ts --only q01,q16     a subset
 */
import "dotenv/config";

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { evalRunMarkdown, goldCheckMarkdown, summarise } from "../src/eval/report";
import { checkGoldQueries, runEvaluation, type EvalDeps } from "../src/eval/runner";
import { loadQuestionSet, type QuestionSet } from "../src/eval/questions";
import { executeReadOnly } from "../src/lib/db/executor";
import { closeServices, getAssistant, getServices, guardFor } from "../src/lib/services";

const QUESTIONS = path.join("eval", "questions.json");
const RESULTS_DIR = path.join("eval", "results");
const RUNS_DIR = path.join("eval", "runs");

function select(set: QuestionSet, only?: string): QuestionSet {
  if (!only) return set;
  const ids = new Set(only.split(",").map((id) => id.trim()));
  return {
    answerable: set.answerable.filter((q) => ids.has(q.id)),
    guardrail: set.guardrail.filter((q) => ids.has(q.id)),
  };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { "gold-only": { type: "boolean", default: false }, only: { type: "string" } },
  });
  const set = select(await loadQuestionSet(QUESTIONS), values.only);
  const services = await getServices();

  const deps: Omit<EvalDeps, "ask"> = {
    guard: guardFor(services.catalog),
    runGold: (sql) => executeReadOnly(services.pool, sql, { timeoutMs: 60_000, maxRows: 1000 }),
    warehouseFingerprint: async () => {
      const { rows } = await services.pool.query(
        `SELECT (SELECT count(*) || ':' || sum(loan_id) FROM mart.fact_loan) || '|' ||
                (SELECT string_agg(n.nspname || '.' || c.relname, ',' ORDER BY 1)
                 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                 WHERE n.nspname IN ('mart', 'public')) AS fingerprint`,
      );
      return String(rows[0].fingerprint);
    },
    log: (message) => console.log(message),
  };

  await mkdir(RESULTS_DIR, { recursive: true });

  if (values["gold-only"]) {
    const records = await checkGoldQueries(set.answerable, {
      ...deps,
      ask: async () => {
        throw new Error("not used in the gold check");
      },
    });
    await writeFile(path.join(RESULTS_DIR, "gold-answers.md"), goldCheckMarkdown(records));
    const failed = records.filter((r) => !r.ok);
    console.log(`\n${records.length - failed.length} of ${records.length} gold queries OK.`);
    if (failed.length > 0) process.exitCode = 1;
    return;
  }

  const assistant = await getAssistant();
  const run = await runEvaluation(set, assistant.model, { ...deps, ask: assistant.ask });
  const stamp = run.startedAt.replace(/[:.]/g, "-");
  await mkdir(RUNS_DIR, { recursive: true });
  await writeFile(path.join(RUNS_DIR, `${stamp}.json`), JSON.stringify(run, null, 2));
  await writeFile(path.join(RESULTS_DIR, "latest.md"), evalRunMarkdown(run));

  const summary = summarise(run);
  console.log(
    `\nExecution accuracy ${summary.correct}/${summary.total} (${summary.accuracy.toFixed(1)}%). ` +
      `Report: ${path.join(RESULTS_DIR, "latest.md")}`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeServices);
