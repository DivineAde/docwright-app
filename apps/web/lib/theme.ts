export type ThemeChoice = "light" | "dark" | "system";
export function readTheme(): ThemeChoice {
  try { const t = localStorage.getItem("dw-theme"); return t === "light" || t === "dark" ? t : "system"; } catch { return "system"; }
}
export function applyTheme(t: ThemeChoice) {
  const el = document.documentElement;
  if (t === "system") delete el.dataset.theme; else el.dataset.theme = t;
  try { if (t === "system") localStorage.removeItem("dw-theme"); else localStorage.setItem("dw-theme", t); } catch {}
}
export const systemDark = () => typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
