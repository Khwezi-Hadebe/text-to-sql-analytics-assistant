import { formatCell, humaniseColumnName, type ChartPoint } from "@/lib/format";

import styles from "./components.module.css";

interface ResultChartProps {
  points: ChartPoint[];
  valueName: string;
}

/** Horizontal bars for a label + number result. The largest value is highlighted. */
export function ResultChart({ points, valueName }: ResultChartProps) {
  const max = Math.max(...points.map((point) => point.value));
  return (
    <figure className={styles.chart} aria-label={`Bar chart of ${humaniseColumnName(valueName)}`}>
      {points.map((point, i) => {
        const width = max > 0 ? (point.value / max) * 100 : 0;
        return (
          <div key={`${point.label}-${i}`} className={styles.barRow}>
            <span className={styles.barLabel} title={point.label}>
              {point.label}
            </span>
            <div className={styles.barTrack}>
              <div
                className={point.value === max ? styles.barTop : styles.bar}
                style={{ width: `${width}%`, animationDelay: `${i * 30}ms` }}
              />
            </div>
            <span className={styles.barValue}>{formatCell(point.value, valueName)}</span>
          </div>
        );
      })}
    </figure>
  );
}
