import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { cookies } from "next/headers";
import { resolveTheme } from "@murmur/shared/client";
import { THEME_COOKIE, THEME_CSS, THEME_SCRIPT, isThemeChoice, type ThemeChoice } from "@/web/theme";
import { Toaster } from "@/web/toaster";
import { Tooltips } from "@/web/tooltip";
import "./globals.css";

const sans = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "Murmur",
  description: "Your audiobooks and podcasts",
  // Added to an iPhone's home screen, it opens full screen like an app. The default status bar
  // keeps pages below it, since only the player pads for the notch.
  appleWebApp: { capable: true, title: "Murmur", statusBarStyle: "default" },
};

async function savedTheme(): Promise<ThemeChoice> {
  const saved = (await cookies()).get(THEME_COOKIE)?.value;
  return isThemeChoice(saved) ? saved : "system";
}

/** The browser's own bar takes the theme's background: per device mode for System. */
export async function generateViewport(): Promise<Viewport> {
  const choice = await savedTheme();
  return {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    themeColor:
      choice === "system"
        ? [
            { media: "(prefers-color-scheme: dark)", color: resolveTheme("system", false).colors.bg },
            { media: "(prefers-color-scheme: light)", color: resolveTheme("system", true).colors.bg },
          ]
        : resolveTheme(choice, false).colors.bg,
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Rendered on the server from a cookie so a chosen theme never flashes the other one first.
  const choice = await savedTheme();
  const theme = choice === "system" ? null : resolveTheme(choice, false);
  return (
    // The theme script fills in the theme for "System" before React hydrates, so the attributes differ.
    <html
      lang="en"
      className={sans.variable}
      data-theme={theme?.base}
      data-palette={theme?.id}
      data-theme-choice={choice}
      suppressHydrationWarning
    >
      <head>
        <style dangerouslySetInnerHTML={{ __html: THEME_CSS }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        {children}
        <Toaster />
        <Tooltips />
      </body>
    </html>
  );
}
