"use client";

import { useEffect, useState } from "react";

import type { SchemaResponse } from "@/lib/api/types";

import styles from "./components.module.css";

export function SchemaPanel() {
  const [schema, setSchema] = useState<SchemaResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/schema")
      .then((response) => (response.ok ? response.json() : Promise.reject(response)))
      .then(setSchema)
      .catch(() => setFailed(true));
  }, []);

  return (
    <section className={styles.card} aria-label="Data available">
      <h2 className={styles.cardTitle}>What is in the data</h2>
      {failed && <p className={styles.muted}>Could not read the schema. Is PostgreSQL running?</p>}
      {!schema && !failed && (
        <>
          <div className={styles.skeleton} />
          <div className={styles.skeleton} style={{ width: "70%" }} />
        </>
      )}
      {schema && (
        <>
          {schema.asOfMonth && (
            <p className={styles.muted} style={{ marginTop: 0 }}>
              Data runs to {schema.asOfMonth}.
            </p>
          )}
          <ul className={styles.tableList}>
            {schema.tables.map((table) => (
              <li key={table.name}>
                <div className={styles.tableName}>{table.name}</div>
                <div className={styles.columns}>{table.columns.join(", ")}</div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

interface HistoryPanelProps {
  questions: string[];
  busy: boolean;
  onAsk: (question: string) => void;
}

export function HistoryPanel({ questions, busy, onAsk }: HistoryPanelProps) {
  if (questions.length === 0) return null;
  return (
    <section className={styles.card} aria-label="Recent questions">
      <h2 className={styles.cardTitle}>Recent questions</h2>
      {questions.map((question) => (
        <button
          key={question}
          type="button"
          className={styles.historyButton}
          onClick={() => onAsk(question)}
          disabled={busy}
        >
          {question}
        </button>
      ))}
    </section>
  );
}
