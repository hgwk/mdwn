import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const css = readFileSync(fileURLToPath(new URL("../styles/theme.css", import.meta.url)), "utf8")

/** oklch to sRGB, enough of it to answer a contrast question. */
function srgb(oklch: string): [number, number, number] {
  const [L, C, H] = oklch.match(/oklch\(([^)]+)\)/)![1].trim().split(/\s+/).map(Number)
  const h = (H * Math.PI) / 180
  const [a, b] = [C * Math.cos(h), C * Math.sin(h)]
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
  return lin.map((v) => Math.max(0, Math.min(1, v))) as [number, number, number]
}

function luminance(colour: string) {
  const [r, g, b] = srgb(colour)
  const channel = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
  const [R, G, B] = [channel(r), channel(g), channel(b)].map((v) =>
    v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * R + 0.7152 * G + 0.0722 * B
}

function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)]
  const [hi, lo] = x > y ? [x, y] : [y, x]
  return (hi + 0.05) / (lo + 0.05)
}

/** The last block whose selector matches, the way the cascade resolves it. */
function tokens(selector: string) {
  const blocks = [...css.matchAll(/(^|\n)([^{}\n]+)\{([^}]*)\}/g)]
  const found = new Map<string, string>()
  for (const [, , heads, body] of blocks) {
    const applies = heads.split(",").map((s) => s.trim()).some((head) => {
      const classes = [...head.matchAll(/\.([a-z-]+)/g)].map((m) => m[1])
      if (!classes.length) return head.trim() === ":root"
      return classes.every((c) => selector.includes(c))
    })
    if (!applies) continue
    for (const [, name, value] of body.matchAll(/(--[a-z-]+)\s*:\s*(oklch\([^)]*\))/g)) {
      found.set(name, value)
    }
  }
  return found
}

const themes = [
  [":root", "light"],
  [":root .comfort-soft", "light softer"],
  [":root .dark", "dark"],
  [":root .dark .comfort-soft", "dark softer"],
] as const

/** Softer lowers the contrast of body text. It must not take secondary text with
    it: the first cut moved the muted foreground along with everything else and put
    muted text on a muted surface at 4.44:1 light and 3.92:1 dark, under the 4.5:1
    WCAG asks of normal text. Every pair a reader actually reads is checked here,
    in every combination the two axes can make. */
describe("what every palette combination is legible at", () => {
  it.each(themes)("keeps body text well clear of the floor in %s", (selector) => {
    const t = tokens(selector)
    expect(contrast(t.get("--background")!, t.get("--foreground")!)).toBeGreaterThan(7)
  })

  it.each(themes)("keeps secondary text above 4.5:1 in %s", (selector) => {
    const t = tokens(selector)
    const muted = t.get("--muted-foreground")!
    for (const surface of ["--background", "--muted", "--sidebar", "--card"] as const) {
      const on = t.get(surface)
      if (!on) continue
      expect(contrast(on, muted), `${surface}`).toBeGreaterThan(4.5)
    }
  })

  // Neither end: pure black on white measures 21:1 and tires the eye, and the
  // brightest text on the darkest ground blooms.
  it.each(themes)("stays away from maximum contrast in %s", (selector) => {
    const t = tokens(selector)
    expect(contrast(t.get("--background")!, t.get("--foreground")!)).toBeLessThan(18)
  })
})
