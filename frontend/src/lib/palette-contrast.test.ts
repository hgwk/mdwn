import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const css = readFileSync(fileURLToPath(new URL("../styles/theme.css", import.meta.url)), "utf8")

/** oklch to linear sRGB, enough of it to answer a contrast question. */
function linear(colour: string): [number, number, number] {
  const [L, C, H] = colour.match(/oklch\(([^)]+)\)/)![1].trim().split(/\s+/).map(Number)
  const h = (H * Math.PI) / 180
  const [a, b] = [C * Math.cos(h), C * Math.sin(h)]
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => Math.max(0, Math.min(1, v))) as [number, number, number]
}

const encode = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
const decode = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)

/** A translucent colour over what it sits on. The browser composites in encoded
    sRGB, not in the linear values the conversion above produces, and blending in
    the wrong space put this 0.7 out - 2.47 against the 3.16 the running app
    measures. */
function over(colour: string, ground: string, alpha: number): [number, number, number] {
  const top = linear(colour).map(encode)
  const bottom = linear(ground).map(encode)
  return top.map((v, i) => decode(v * alpha + bottom[i] * (1 - alpha))) as [number, number, number]
}

function luminance(rgb: [number, number, number]) {
  const [R, G, B] = rgb
  return 0.2126 * R + 0.7152 * G + 0.0722 * B
}

function contrast(a: string | [number, number, number], b: string | [number, number, number]) {
  const value = (c: typeof a) => luminance(typeof c === "string" ? linear(c) : c)
  const [x, y] = [value(a), value(b)]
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

  /** The faintest ink the app draws: Markdown punctuation, deliberately receded so
      the prose reads, at 72% of the muted foreground over the background. Faint is
      the point and 4.5:1 is not the bar for it, but it is syntax a reader is
      editing and it has to stay above the 3:1 floor. Measured in the running app
      at 3.16 light and 3.54 dark, and the softer palettes do not move it. Checked
      here because it is derived rather than declared, so lowering a token would
      take it down with nothing else noticing. */
  it.each(themes)("keeps Markdown punctuation above the floor in %s", (selector) => {
    const t = tokens(selector)
    const punctuation = over(t.get("--muted-foreground")!, t.get("--background")!, 0.72)
    expect(contrast(t.get("--background")!, punctuation)).toBeGreaterThan(3)
  })

  // Neither end: pure black on white measures 21:1 and tires the eye, and the
  // brightest text on the darkest ground blooms.
  it.each(themes)("stays away from maximum contrast in %s", (selector) => {
    const t = tokens(selector)
    expect(contrast(t.get("--background")!, t.get("--foreground")!)).toBeLessThan(18)
  })
})
