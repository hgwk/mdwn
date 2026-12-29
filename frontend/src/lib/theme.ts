export type ThemeMode = "system" | "light" | "dark"
export type Theme = "light" | "dark"

/**
 * How hard the contrast is, kept apart from which theme is on.
 *
 * The strongest finding on reading comfort is that a screen should sit near the
 * brightness of the room around it, which is what following the system already
 * does. Folding softness into that list would make a reader choose between the
 * two - soft, or matching the room - so it is its own axis and works with all
 * three modes.
 *
 * Soft is not a second palette. Pure black on white measures 21:1 and is
 * tiring; light text on a very dark background blooms, which is painful with
 * astigmatism. MDWN already avoids both ends - 16.4:1 light, 14.2:1 dark - and
 * soft steps further in: 12.6:1 and 10.6:1, still well past the 7:1 that WCAG
 * asks of body text at its strictest.
 */
export type Comfort = "normal" | "soft"

const storageKey = "mdwn.theme"
const comfortKey = "mdwn.comfort"
const cycle: ThemeMode[] = ["system", "light", "dark"]

export function resolveTheme(mode: ThemeMode, systemDark: boolean): Theme {
  if (mode === "system") return systemDark ? "dark" : "light"
  return mode
}

export function nextThemeMode(mode: ThemeMode): ThemeMode {
  const index = cycle.indexOf(mode)
  return cycle[(index + 1) % cycle.length]
}

export function readThemeMode(): ThemeMode {
  const stored = localStorage.getItem(storageKey)
  return cycle.includes(stored as ThemeMode) ? (stored as ThemeMode) : "system"
}

export function storeThemeMode(mode: ThemeMode) {
  if (mode === "system") localStorage.removeItem(storageKey)
  else localStorage.setItem(storageKey, mode)
}

export function prefersDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
}

/** The system's Increase Contrast, which contrast.css answers. */
export function prefersMoreContrast(): boolean {
  return window.matchMedia?.("(prefers-contrast: more)").matches ?? false
}

export function readComfort(): Comfort {
  return localStorage.getItem(comfortKey) === "soft" ? "soft" : "normal"
}

export function storeComfort(comfort: Comfort) {
  if (comfort === "normal") localStorage.removeItem(comfortKey)
  else localStorage.setItem(comfortKey, comfort)
}

export function applyTheme(theme: Theme, comfort: Comfort = readComfort()) {
  document.documentElement.classList.toggle("dark", theme === "dark")
  document.documentElement.classList.toggle("comfort-soft", comfort === "soft")
  document.documentElement.style.colorScheme = theme
}

/** Paints the stored theme before React mounts so the window never flashes. */
export function applyStoredTheme() {
  applyTheme(resolveTheme(readThemeMode(), prefersDark()), readComfort())
}
