"use client";

import { useState } from "react";

import styles from "./components.module.css";

export function SqlPanel({ sql, title = "The SQL that ran" }: { sql: string; title?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div>
      <div className={styles.sqlHeader}>
        <h3 className={styles.cardTitle} style={{ margin: 0 }}>
          {title}
        </h3>
        <button type="button" className={styles.ghostButton} onClick={copy}>
          {copied ? "Copied" : "Copy SQL"}
        </button>
      </div>
      <pre className={styles.sql}>
        <code>{sql}</code>
      </pre>
    </div>
  );
}
