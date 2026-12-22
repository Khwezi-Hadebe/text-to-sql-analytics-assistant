"use client";

import { useState, type FormEvent, type KeyboardEvent } from "react";

import { QUESTION_MAX_LENGTH } from "@/lib/api/types";

import styles from "./components.module.css";

export const EXAMPLE_QUESTIONS = [
  "What is the default rate by grade?",
  "Which 5 states have the most loans?",
  "How many loans were issued each year?",
  "What is the loss rate by grade for matured 36-month loans?",
  "What is the default rate for borrowers who rent compared with those who have a mortgage?",
];

interface AskFormProps {
  busy: boolean;
  onAsk: (question: string) => void;
}

export function AskForm({ busy, onAsk }: AskFormProps) {
  const [question, setQuestion] = useState("");
  const trimmed = question.trim();
  const canSubmit = !busy && trimmed.length >= 3;

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (canSubmit) onAsk(trimmed);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter asks; Shift+Enter adds a new line.
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  }

  function askExample(example: string) {
    setQuestion(example);
    if (!busy) onAsk(example);
  }

  return (
    <section aria-label="Ask a question">
      <form className={styles.askCard} onSubmit={submit}>
        <label htmlFor="question" className={styles.muted}>
          Your question
        </label>
        <textarea
          id="question"
          className={styles.textarea}
          value={question}
          maxLength={QUESTION_MAX_LENGTH}
          placeholder="e.g. How did the default rate of grade C loans change between 2013 and 2015?"
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={handleKeyDown}
          autoFocus
        />
        <div className={styles.askFooter}>
          <span className={styles.muted}>
            {question.length}/{QUESTION_MAX_LENGTH}
            <span className={styles.hint}> · Enter to ask, Shift+Enter for a new line</span>
          </span>
          <button type="submit" className={styles.button} disabled={!canSubmit}>
            {busy ? "Working…" : "Ask"}
          </button>
        </div>
      </form>
      <div className={styles.chips} aria-label="Example questions">
        {EXAMPLE_QUESTIONS.map((example) => (
          <button
            key={example}
            type="button"
            className={styles.chip}
            onClick={() => askExample(example)}
            disabled={busy}
          >
            {example}
          </button>
        ))}
      </div>
    </section>
  );
}
