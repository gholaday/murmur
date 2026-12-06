import { THEMES, isThemeChoice, resolveTheme, type ThemeChoice, type ThemeColors } from "@murmur/shared/client";

export { isThemeChoice };
export type { ThemeChoice };

export const THEME_COOKIE = "murmur_theme";

const cssVar = (key: string) => "--" + key.replace(/[A-Z0-9]/g, (c) => "-" + c.toLowerCase());

const vars = (colors: ThemeColors) =>
  Object.entries(colors)
    .map(([k, v]) => `${cssVar(k)}:${v}`)
    .join(";");

/**
 * Every theme's colours as CSS variables, keyed on `data-palette`. Dark is also the plain `:root`,
 * so the page has colours before any attribute is set.
 */
export const THEME_CSS = THEMES.map((t) => `:root${t.id === "dark" ? "" : `[data-palette="${t.id}"]`}{${vars(t.colors)}}`).join("\n");

/**
 * Runs in the page's head before anything paints. `data-palette` is the theme's id and `data-theme`
 * its base, "light" or "dark", so the stylesheet writes each light-only rule once. A chosen theme
 * comes from the server; "System" (no attributes yet) follows the device, now and when it changes.
 */
export const THEME_SCRIPT = `(function(){var d=document.documentElement,m=matchMedia("(prefers-color-scheme: light)");function f(){if(d.dataset.themeChoice==="system")d.dataset.theme=d.dataset.palette=m.matches?"light":"dark"}f();m.addEventListener("change",f)})()`;

/** Applies a theme now and remembers it in a cookie, so the server renders it next time. */
export function applyTheme(choice: ThemeChoice) {
  const root = document.documentElement;
  const theme = resolveTheme(choice, matchMedia("(prefers-color-scheme: light)").matches);
  root.dataset.themeChoice = choice;
  root.dataset.palette = theme.id;
  root.dataset.theme = theme.base;
  // The browser's own bar: per device mode for System, else the theme's background.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const media = meta.getAttribute("media");
    meta.content = choice === "system" && media ? resolveTheme("system", media.includes("light")).colors.bg : theme.colors.bg;
  }
  document.cookie = `${THEME_COOKIE}=${choice}; path=/; max-age=${400 * 24 * 60 * 60}; samesite=lax`;
}

export function currentTheme(): ThemeChoice {
  const match = /(?:^|; )murmur_theme=(\w+)/.exec(document.cookie);
  return isThemeChoice(match?.[1]) ? match[1] : "system";
}
