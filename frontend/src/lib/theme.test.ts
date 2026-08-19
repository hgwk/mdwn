import { describe, expect, it } from "vitest"

import { nextThemeMode, resolveTheme } from "@/lib/theme"

describe("resolveTheme", () => {
  it("follows the system preference in system mode", () => {
    expect(resolveTheme("system", true)).toBe("dark")
    expect(resolveTheme("system", false)).toBe("light")
  })

  it("ignores the system preference once a theme is chosen", () => {
    expect(resolveTheme("light", true)).toBe("light")
    expect(resolveTheme("dark", false)).toBe("dark")
  })
})

describe("nextThemeMode", () => {
  it("cycles system to light to dark and back", () => {
    expect(nextThemeMode("system")).toBe("light")
    expect(nextThemeMode("light")).toBe("dark")
    expect(nextThemeMode("dark")).toBe("system")
  })
})
