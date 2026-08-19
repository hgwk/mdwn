import { useCallback, useEffect, useState } from "react"

import {
  applyTheme,
  nextThemeMode,
  prefersDark,
  readThemeMode,
  resolveTheme,
  storeThemeMode,
  type ThemeMode,
} from "@/lib/theme"

export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(readThemeMode)
  const [systemDark, setSystemDark] = useState(prefersDark)

  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)")
    const listener = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    query.addEventListener("change", listener)
    return () => query.removeEventListener("change", listener)
  }, [])

  useEffect(() => {
    applyTheme(resolveTheme(mode, systemDark))
  }, [mode, systemDark])

  const cycleTheme = useCallback(() => {
    setMode((current) => {
      const next = nextThemeMode(current)
      storeThemeMode(next)
      return next
    })
  }, [])

  return { mode, theme: resolveTheme(mode, systemDark), cycleTheme }
}
