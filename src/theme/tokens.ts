/**
 * The only place colour values live. Palette: mint (main, ~60%), purple (secondary, ~30%)
 * and mango (accent, ~10%, for calls to action and highlights).
 *
 * `cssVariables()` turns these into CSS custom properties that globals.css uses, so changing
 * a colour here changes it everywhere.
 */
export const palette = {
  mint50: "#F3FBF7",
  mint100: "#E3F6EC",
  mint200: "#C6EDD9",
  mint400: "#7FD6AE",
  purple900: "#22163F",
  purple700: "#3B2A6B",
  purple500: "#6A4FB3",
  purple200: "#D9D0F2",
  mango500: "#FF9F1C",
  mango600: "#E9850A",
  mango100: "#FFEBCC",
  danger: "#B4233C",
  white: "#FFFFFF",
} as const;

export const theme = {
  background: palette.mint50,
  surface: palette.mint100,
  surfaceGlass: "rgba(255, 255, 255, 0.62)",
  border: palette.mint200,
  textStrong: palette.purple900,
  text: palette.purple700,
  textMuted: palette.purple500,
  secondary: palette.purple700,
  secondarySoft: palette.purple200,
  accent: palette.mango500,
  accentHover: palette.mango600,
  accentSoft: palette.mango100,
  highlight: palette.mint400,
  danger: palette.danger,
  onSecondary: palette.white,
  onAccent: palette.purple900,
  shadow: "rgba(34, 22, 63, 0.35)",
} as const;

/** CSS custom properties, e.g. `--color-accent: #FF9F1C;`, for the :root rule. */
export function cssVariables(): string {
  const toKebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  const lines = Object.entries(theme).map(([name, value]) => `--color-${toKebab(name)}: ${value};`);
  return `:root { ${lines.join(" ")} }`;
}
