// Every theme's colours, for the web player (CSS variables) and the app (useTheme). Each theme is
// built on a dark or light base: the base decides the status bar, the device's colour scheme and
// the few rules that differ between dark and light (cover tints, shadows).

export type ThemeColors = {
  bg: string;
  bgDeep: string;
  surface: string;
  surface2: string;
  chip: string;
  line: string;
  track: string;
  text: string;
  text2: string;
  muted: string;
  faint: string;
  accent: string;
  onAccent: string;
  danger: string;
  /** The listening stats' kinds besides books, which use the accent. */
  statEpisode: string;
  statMusic: string;
  statWatch: string;
  nav: string;
  /** Unselected tabs in the bottom bar. */
  tabInactive: string;
};

type ThemeBase = "dark" | "light";

/** The Murmur mark's bars, top to bottom: the same in every theme and on every icon. */
export const MARK_COLORS = ["#b9c1ff", "#7f8cf6"] as const;

type Theme = { id: string; label: string; base: ThemeBase; colors: ThemeColors };

const DARK_DANGER = "#ff8a8a";
const LIGHT_DANGER = "#c43c3c";

/** In the order the Theme sheet lists them: the two defaults, then light ones, then dark ones. */
export const THEMES = [
  {
    id: "dark",
    label: "Dark",
    base: "dark",
    colors: {
      bg: "#111214", bgDeep: "#0b0b0d", surface: "#1c1d21", surface2: "#26272c", chip: "#212226", line: "#222327", track: "#2b2c31",
      text: "#f3f1ec", text2: "#d6d4cf", muted: "#a9a7a2", faint: "#7e7c78", accent: "#8e9bff", onAccent: "#141833",
      danger: DARK_DANGER, statEpisode: "#f2a65a", statMusic: "#4fb39a", statWatch: "#e27fae", nav: "#17181b", tabInactive: "#9a9aa0",
    },
  },
  {
    // Soft grey-white rather than paper white, so it doesn't glare.
    id: "light",
    label: "Light",
    base: "light",
    colors: {
      bg: "#f1f1ee", bgDeep: "#e8e7e3", surface: "#f8f8f6", surface2: "#e4e3df", chip: "#e4e3df", line: "#dcdbd6", track: "#dad9d4",
      text: "#17171a", text2: "#3a3936", muted: "#64635f", faint: "#85847f", accent: "#4f5bd5", onAccent: "#ffffff",
      danger: LIGHT_DANGER, statEpisode: "#b05d0e", statMusic: "#1e7a63", statWatch: "#b03a72", nav: "#f8f8f6", tabInactive: "#85847f",
    },
  },
  {
    id: "paper",
    label: "Paper",
    base: "light",
    colors: {
      bg: "#f4efe4", bgDeep: "#ebe4d5", surface: "#fbf7ee", surface2: "#e7dfcd", chip: "#e7dfcd", line: "#e2d9c6", track: "#ddd3bf",
      text: "#2a2218", text2: "#463b2d", muted: "#6b604f", faint: "#877b68", accent: "#2f6b8a", onAccent: "#ffffff",
      danger: "#b3392f", statEpisode: "#a05c18", statMusic: "#3d7a55", statWatch: "#a23f6c", nav: "#fbf7ee", tabInactive: "#877b68",
    },
  },
  {
    id: "sage",
    label: "Sage",
    base: "light",
    colors: {
      bg: "#f1f4ee", bgDeep: "#e7ece2", surface: "#fafcf7", surface2: "#e2e8dc", chip: "#e2e8dc", line: "#dce3d5", track: "#d6ddcf",
      text: "#1b241c", text2: "#36423a", muted: "#5d6a5f", faint: "#7f8a80", accent: "#2e7d4f", onAccent: "#ffffff",
      danger: "#b3392f", statEpisode: "#a85d17", statMusic: "#2c6f8f", statWatch: "#a83d6b", nav: "#fafcf7", tabInactive: "#7f8a80",
    },
  },
  {
    id: "rose",
    label: "Rose",
    base: "light",
    colors: {
      bg: "#faf3f3", bgDeep: "#f1e6e6", surface: "#fffafa", surface2: "#f0e2e3", chip: "#f0e2e3", line: "#ecdcdd", track: "#e6d5d6",
      text: "#2a1c1f", text2: "#47343a", muted: "#6f5c61", faint: "#8e7b80", accent: "#b23a62", onAccent: "#ffffff",
      danger: "#b3392f", statEpisode: "#a05c18", statMusic: "#1e7a63", statWatch: "#6a4fc4", nav: "#fffafa", tabInactive: "#8e7b80",
    },
  },
  {
    id: "forest",
    label: "Forest",
    base: "dark",
    colors: {
      bg: "#0f1512", bgDeep: "#0a0f0c", surface: "#18201b", surface2: "#232d26", chip: "#1c241f", line: "#1d2620", track: "#29342d",
      text: "#eef1ea", text2: "#d3d9cf", muted: "#a2ab9f", faint: "#788274", accent: "#8fd19e", onAccent: "#10261a",
      danger: DARK_DANGER, statEpisode: "#e8b25c", statMusic: "#6fb7d6", statWatch: "#e48aa8", nav: "#131a16", tabInactive: "#a2ab9f",
    },
  },
  {
    id: "ocean",
    label: "Ocean",
    base: "dark",
    colors: {
      bg: "#0d1418", bgDeep: "#091014", surface: "#15202a", surface2: "#1f2c37", chip: "#18242e", line: "#1a2630", track: "#24323e",
      text: "#eef3f6", text2: "#d0dbe2", muted: "#9fb0bb", faint: "#738591", accent: "#5ec8d8", onAccent: "#08262b",
      danger: DARK_DANGER, statEpisode: "#f2a65a", statMusic: "#a6d56b", statWatch: "#e27fae", nav: "#111b22", tabInactive: "#9fb0bb",
    },
  },
  {
    id: "dusk",
    label: "Dusk",
    base: "dark",
    colors: {
      bg: "#15111a", bgDeep: "#0f0c13", surface: "#1f1a26", surface2: "#2b2433", chip: "#241e2b", line: "#251f2c", track: "#322a3a",
      text: "#f4eff6", text2: "#dcd4e0", muted: "#ada3b4", faint: "#827889", accent: "#f5a97f", onAccent: "#2e160a",
      danger: DARK_DANGER, statEpisode: "#b9a3ff", statMusic: "#5cc2a7", statWatch: "#ec8fd6", nav: "#1a1520", tabInactive: "#ada3b4",
    },
  },
  {
    id: "navy",
    label: "Navy",
    base: "dark",
    colors: {
      bg: "#0e1220", bgDeep: "#0a0d18", surface: "#171c2e", surface2: "#212840", chip: "#1a2033", line: "#1b2135", track: "#273049",
      text: "#eef0f7", text2: "#d2d6e4", muted: "#a2a8bd", faint: "#747b92", accent: "#f2c14e", onAccent: "#2a1f02",
      danger: DARK_DANGER, statEpisode: "#ff8f7a", statMusic: "#4fb39a", statWatch: "#e27fae", nav: "#131828", tabInactive: "#a2a8bd",
    },
  },
] as const satisfies readonly Theme[];

type ThemeId = (typeof THEMES)[number]["id"];

/** A theme, or "system": Dark or Light, following the device. */
export type ThemeChoice = "system" | ThemeId;

export const THEME_CHOICES: { id: ThemeChoice; label: string }[] = [
  { id: "system", label: "System" },
  ...THEMES.map((t) => ({ id: t.id, label: t.label })),
];

export function isThemeChoice(v: unknown): v is ThemeChoice {
  return v === "system" || THEMES.some((t) => t.id === v);
}

/** The theme a choice shows, given whether the device is in light mode. */
export function resolveTheme(choice: ThemeChoice, deviceLight: boolean): Theme {
  const id = choice === "system" ? (deviceLight ? "light" : "dark") : choice;
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}
