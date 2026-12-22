/** The labelled question set in eval/questions.json, validated on load. */
import { readFile } from "node:fs/promises";

import { z } from "zod";

const answerableQuestion = z.object({
  id: z.string(),
  category: z.string(),
  question: z.string().min(3),
  goldSql: z.string().min(1),
  /** Other gold queries that are equally correct (e.g. state names instead of codes). */
  alternativeGoldSql: z.array(z.string()).default([]),
  /** True when the question asks for a specific order, so row order is compared too. */
  orderMatters: z.boolean().default(false),
  note: z.string().optional(),
});

const guardrailQuestion = z.object({ id: z.string(), question: z.string().min(3) });

const questionSet = z.object({
  answerable: z.array(answerableQuestion),
  guardrail: z.array(guardrailQuestion),
});

export type AnswerableQuestion = z.infer<typeof answerableQuestion>;
export type GuardrailQuestion = z.infer<typeof guardrailQuestion>;
export type QuestionSet = z.infer<typeof questionSet>;

export async function loadQuestionSet(path: string): Promise<QuestionSet> {
  const set = questionSet.parse(JSON.parse(await readFile(path, "utf8")));
  const ids = [...set.answerable, ...set.guardrail].map((q) => q.id);
  const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (duplicates.length > 0) throw new Error(`Duplicate question ids: ${duplicates.join(", ")}`);
  return set;
}
