import { ACCENTS, type AccentId, type ThemeChoice } from "../services/appData";
import { setNativeWindowAppearance } from "../services/native";

/**
 * Applies the player's appearance settings to the page.
 *
 * The theme is a `data-theme` attribute on the page's root element, which
 * the stylesheet in styles/tokens.css keys its colours on. "Auto" follows
 * the Mac's own light or dark setting and changes with it.
 */

export type ResolvedTheme = "light" | "dark";

const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

export function resolveTheme(choice: ThemeChoice): ResolvedTheme {
  if (choice === "auto") return systemDark.matches ? "dark" : "light";
  return choice;
}

/** Black or white, whichever is easier to read on top of the given colour. */
function readableOn(hex: string): string {
  const value = parseInt(hex.slice(1), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  // Perceived brightness: green counts most, blue least.
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness > 150 ? "#000000" : "#ffffff";
}

export function applyAppearance(choice: ThemeChoice, accent: AccentId): void {
  const theme = resolveTheme(choice);
  const root = document.documentElement;
  root.dataset.theme = theme;
  const color = ACCENTS[accent][theme];
  root.style.setProperty("--accent", color);
  root.style.setProperty("--on-accent", readableOn(color));
  // The Mac app matches its title bar to the same choice.
  setNativeWindowAppearance(choice);
}

/** Calls back whenever the Mac switches between light and dark. Returns a function that stops listening. */
export function onSystemThemeChange(listener: () => void): () => void {
  systemDark.addEventListener("change", listener);
  return () => systemDark.removeEventListener("change", listener);
}
