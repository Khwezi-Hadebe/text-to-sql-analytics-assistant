import type { AskResponse } from "@/lib/api/types";
import { chartPoints } from "@/lib/format";

import styles from "./components.module.css";
import { ResultChart } from "./ResultChart";
import { ResultTable } from "./ResultTable";
import { SqlPanel } from "./SqlPanel";

export function EmptyState() {
  return (
    <div className={styles.empty}>
      <h2>Ask about 2.26 million loans</h2>
      <p className={styles.muted}>
        Lending Club personal loans, 2007 to 2018. Try one of the examples above, or ask your own.
      </p>
      <div className={styles.steps}>
        {[
          [
            "Claude writes SQL",
            "From your question, the schema and my definition of default rate.",
          ],
          ["The app checks it", "Parsed by PostgreSQL's own parser: one SELECT, mart tables only."],
          ["PostgreSQL runs it", "As a read-only role, with a timeout and a row limit."],
        ].map(([title, text], i) => (
          <div key={title} className={styles.step}>
            <span className={styles.stepNumber}>{i + 1}</span>
            <h3 className={styles.cardTitle} style={{ marginBottom: "0.25rem" }}>
              {title}
            </h3>
            <p className={styles.muted} style={{ margin: 0 }}>
              {text}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function LoadingState({ question }: { question: string }) {
  return (
    <div className={styles.card} role="status" aria-live="polite">
      <div className={styles.loadingBar} />
      <p className={styles.explanation}>{question}</p>
      <p className={styles.muted}>Writing the SQL, checking it is read-only and running it…</p>
      <div className={styles.skeleton} style={{ width: "92%" }} />
      <div className={styles.skeleton} style={{ width: "78%" }} />
      <div className={styles.skeleton} style={{ width: "85%" }} />
    </div>
  );
}

export function AnswerView({ question, response }: { question: string; response: AskResponse }) {
  if (response.status === "error") {
    return (
      <div className={`${styles.errorNotice} ${styles.fadeIn}`} role="alert">
        <h2 className={styles.errorTitle}>Something went wrong</h2>
        <p style={{ margin: 0 }}>{response.error}</p>
      </div>
    );
  }

  if (response.status === "declined") {
    return (
      <div className={`${styles.notice} ${styles.fadeIn}`}>
        <h2 className={styles.cardTitle}>I can&apos;t answer that one</h2>
        <p style={{ margin: 0 }}>{response.reason}</p>
      </div>
    );
  }

  if (response.status === "failed") {
    const allBlocked = response.attempts.every((attempt) => attempt.outcome === "blocked");
    return (
      <div className={`${styles.errorNotice} ${styles.fadeIn}`} role="alert">
        <h2 className={styles.errorTitle}>
          {allBlocked
            ? "Stopped by the guardrails"
            : "That question did not produce a working query"}
        </h2>
        <p style={{ margin: 0 }}>{response.error}</p>
        <ul className={styles.attemptList}>
          {response.attempts.map((attempt, i) => (
            <li key={i}>
              <SqlPanel sql={attempt.sql} title={`Attempt ${i + 1}: ${attempt.outcome}`} />
              {attempt.message && <p className={styles.muted}>{attempt.message}</p>}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const { result } = response;
  const points = chartPoints(result.columns, result.rows);
  return (
    <div className={`${styles.stack} ${styles.fadeIn}`}>
      <div className={styles.card}>
        <p className={styles.muted} style={{ marginTop: 0 }}>
          {question}
        </p>
        <p className={styles.explanation}>{response.explanation}</p>
        <div className={styles.metaRow}>
          <span className={styles.metaAccent}>
            {result.rowCount} {result.rowCount === 1 ? "row" : "rows"}
            {result.truncated ? " (first rows only)" : ""}
          </span>
          <span className={styles.meta}>{result.durationMs} ms in PostgreSQL</span>
          <span className={styles.meta}>
            {response.attempts.length === 1 ? "first try" : `${response.attempts.length} attempts`}
          </span>
          {response.tables.map((table) => (
            <span key={table} className={styles.meta}>
              {table}
            </span>
          ))}
        </div>
      </div>

      {points && (
        <div className={styles.card}>
          <ResultChart points={points} valueName={result.columns[1]!.name} />
        </div>
      )}

      <div className={styles.card}>
        <ResultTable result={result} />
      </div>

      <div className={styles.card}>
        <SqlPanel sql={response.sql} />
        <p className={styles.muted} style={{ marginBottom: 0 }}>
          Model {response.model}. Ran as the read-only role analytics_reader.
        </p>
      </div>
    </div>
  );
}
