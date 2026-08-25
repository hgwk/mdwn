import { useCallback, useEffect, useState } from "react"

import {
  applyTheme,
  nextThemeMode,
  prefersDark,
  readComfort,
  readThemeMode,
  resolveTheme,
  storeComfort,
  storeThemeMode,
  type Comfort,
  type ThemeMode,
} from "@/lib/theme"

export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(readThemeMode)
  const [comfort, setComfortState] = useState<Comfort>(readComfort)
  const [systemDark, setSystemDark] = useState(prefersDark)

  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)")
    // macOS switches appearance on a schedule, and a change event that arrives
    // while this window is hidden or throttled is simply gone - nothing read the
    // preference again, so the theme stayed wrong until the next change, which
    // can be the next sunrise. Re-reading whenever the window comes back closes
    // that, and also the narrower window between the initial render's read and
    // this listener being attached.
    const sync = () => setSystemDark(query.matches)
    sync()
    const listener = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    query.addEventListener("change", listener)
    document.addEventListener("visibilitychange", sync)
    window.addEventListener("focus", sync)
    return () => {
      query.removeEventListener("change", listener)
      document.removeEventListener("visibilitychange", sync)
      window.removeEventListener("focus", sync)
    }
  }, [])

  useEffect(() => {
    applyTheme(resolveTheme(mode, systemDark), comfort)
  }, [comfort, mode, systemDark])

  const cycleTheme = useCallback(() => {
    setMode((current) => {
      const next = nextThemeMode(current)
      storeThemeMode(next)
      return next
    })
  }, [])

  const setComfort = useCallback((next: Comfort) => {
    storeComfort(next)
    setComfortState(next)
  }, [])

  const setThemeMode = useCallback((next: ThemeMode) => {
    storeThemeMode(next)
    setMode(next)
  }, [])

  return { mode, theme: resolveTheme(mode, systemDark), cycleTheme, comfort, setComfort, setThemeMode }
}
