import { useColorScheme } from "react-native";
import { isThemeChoice, resolveTheme, storageKeys, type ThemeChoice, type ThemeColors, THEMES } from "@murmur/shared/client";
import { createSavedStore } from "./lib/store";

// Every theme's colours come from packages/shared (themes.ts), the same list as the web's.

export type Theme = ThemeColors & {
  /** Built on the dark base: the status bar, cover tints and shadows follow this, not the theme. */
  isDark: boolean;
};

/** Each theme once, so useTheme hands back the same object until the theme changes. */
const BUILT = new Map<string, Theme>(THEMES.map((th) => [th.id, { ...th.colors, isDark: th.base === "dark" }]));

const darkTheme = BUILT.get("dark")!;

export const fonts = {
  regular: "PlusJakartaSans_400Regular",
  medium: "PlusJakartaSans_500Medium",
  semibold: "PlusJakartaSans_600SemiBold",
  bold: "PlusJakartaSans_700Bold",
  extrabold: "PlusJakartaSans_800ExtraBold",
};

/** Blends two #rrggbb colours; `amount` is the share of `a`. Falls back to `b` if `a` isn't hex. */
export function mixColor(a: string, b: string, amount: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  if (pa.some(Number.isNaN) || pb.some(Number.isNaN)) return b;
  return `#${pa.map((v, i) => Math.round(v * amount + pb[i]! * (1 - amount)).toString(16).padStart(2, "0")).join("")}`;
}

const DEFAULT_MODE: ThemeChoice = "dark";

const mode = createSavedStore<ThemeChoice>(storageKeys.theme, DEFAULT_MODE);

export const setThemeMode = mode.set;

/** The saved choice, or the default if it names a theme that's gone. */
export function useThemeMode(): ThemeChoice {
  const m = mode.useValue();
  return isThemeChoice(m) ? m : DEFAULT_MODE;
}

/** Dark by default, like the spec; You > Appearance picks another theme or follows the system. */
export function useTheme(): Theme {
  const m = useThemeMode();
  const system = useColorScheme();
  return BUILT.get(resolveTheme(m, system === "light").id) ?? darkTheme;
}
