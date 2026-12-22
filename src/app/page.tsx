"use client";

import { useEffect, useState } from "react";

import { AnswerView, EmptyState, LoadingState } from "@/components/AnswerView";
import { AskForm } from "@/components/AskForm";
import { HistoryPanel, SchemaPanel } from "@/components/SidePanel";
import type { AskResponse } from "@/lib/api/types";

import styles from "./page.module.css";

type View =
  | { state: "empty" }
  | { state: "loading"; question: string }
  | { state: "done"; question: string; response: AskResponse };

async function postQuestion(question: string): Promise<AskResponse> {
  try {
    const response = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });
    return (await response.json()) as AskResponse;
  } catch {
    return { status: "error", error: "Could not reach the server. Is `make dev` running?" };
  }
}

export default function HomePage() {
  const [view, setView] = useState<View>({ state: "empty" });
  const [history, setHistory] = useState<string[]>([]);
  const busy = view.state === "loading";

  async function ask(question: string) {
    setView({ state: "loading", question });
    setHistory((previous) => [question, ...previous.filter((q) => q !== question)].slice(0, 8));
    window.history.replaceState(null, "", `?q=${encodeURIComponent(question)}`);
    const response = await postQuestion(question);
    setView({ state: "done", question, response });
  }

  // A link such as /?q=What+is+the+default+rate+by+grade%3F asks that question on load.
  useEffect(() => {
    const shared = new URLSearchParams(window.location.search).get("q")?.trim();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off read of the URL on mount
    if (shared) void ask(shared);
  }, []);

  return (
    <main className={styles.shell}>
      <header className={styles.topBar}>
        <div className={styles.brand}>
          <span className={styles.logo} aria-hidden>
            SQL
          </span>
          Loan Book Analyst
        </div>
        <span className={styles.badge}>
          <span className={styles.dot} aria-hidden />
          Read-only PostgreSQL
        </span>
      </header>

      <section className={styles.hero}>
        <h1 className={styles.title}>
          Ask the loan book <span className={styles.gradientText}>in plain English</span>
        </h1>
        <p className={styles.lede}>
          Claude writes the SQL, the app checks it can only read, and you see the query next to the
          answer.
        </p>
      </section>

      <AskForm busy={busy} onAsk={ask} />

      <div className={styles.grid}>
        <div aria-live="polite">
          {view.state === "empty" && <EmptyState />}
          {view.state === "loading" && <LoadingState question={view.question} />}
          {view.state === "done" && (
            <AnswerView question={view.question} response={view.response} />
          )}
        </div>
        <aside className={styles.side}>
          <SchemaPanel />
          <HistoryPanel questions={history} busy={busy} onAsk={ask} />
        </aside>
      </div>
    </main>
  );
}
