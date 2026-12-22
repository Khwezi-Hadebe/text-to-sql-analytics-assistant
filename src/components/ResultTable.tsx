import type { QueryResult } from "@/lib/db/executor";
import { formatCell, humaniseColumnName, isNumericType } from "@/lib/format";

import styles from "./components.module.css";

export function ResultTable({ result }: { result: QueryResult }) {
  if (result.rowCount === 0) {
    return <p className={styles.muted}>The query ran but returned no rows.</p>;
  }
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            {result.columns.map((column, i) => (
              <th
                key={`${column.name}-${i}`}
                scope="col"
                className={isNumericType(column.dataTypeId) ? styles.numeric : undefined}
              >
                {humaniseColumnName(column.name)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((row, r) => (
            <tr key={r}>
              {row.map((value, c) => {
                const column = result.columns[c]!;
                return (
                  <td
                    key={c}
                    className={isNumericType(column.dataTypeId) ? styles.numeric : undefined}
                  >
                    {formatCell(value, column.name)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
