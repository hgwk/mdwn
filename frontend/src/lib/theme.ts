export type ThemeMode = "system" | "light" | "dark"
export type Theme = "light" | "dark"

const storageKey = "mdwn.theme"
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

export function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark")
  document.documentElement.style.colorScheme = theme
}

/** Paints the stored theme before React mounts so the window never flashes. */
export function applyStoredTheme() {
  applyTheme(resolveTheme(readThemeMode(), prefersDark()))
}
