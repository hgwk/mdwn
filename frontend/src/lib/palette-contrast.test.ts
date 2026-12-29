import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const css = readFileSync(fileURLToPath(new URL("../styles/theme.css", import.meta.url)), "utf8")
/** What Increase Contrast changes, on top of the rest. */
const raised = `${css}\n${readFileSync(fileURLToPath(new URL("../styles/contrast.css", import.meta.url)), "utf8").replace(/@media[^{]*\{/, "")}`
const settingsPanel = readFileSync(
  fileURLToPath(new URL("../components/settings-panel.tsx", import.meta.url)), "utf8",
)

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

/** A token as it is actually painted: a translucent line is the colour it sits on
    plus whatever of itself comes through. */
function resolve(value: string, ground: string): [number, number, number] {
  const alpha = /\/\s*([\d.]+)%/.exec(value)
  if (!alpha) return linear(value)
  return over(value.replace(/\s*\/\s*[\d.]+%/, ""), ground, Number(alpha[1]) / 100)
}

function apart(a: [number, number, number], b: [number, number, number]) {
  return Math.hypot(...a.map((v, i) => v - b[i]))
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
function tokens(selector: string, sheet = css) {
  const blocks = [...sheet.matchAll(/(^|\n)([^{}\n]+)\{([^}]*)\}/g)]
  const found = new Map<string, string>()
  for (const [, , heads, body] of blocks) {
    const applies = heads.split(",").map((s) => s.trim()).some((head) => {
      // A class inside :not() is what the block refuses, not what it needs. The
      // difference is the whole point here: the softer palette is scoped away
      // from the dark root, and a model that reads the negation as a requirement
      // would report a leak that the browser does not have - or miss one it does.
      const refused = [...head.matchAll(/:not\(([^)]*)\)/g)]
        .flatMap((m) => [...m[1].matchAll(/\.([a-z-]+)/g)].map((c) => c[1]))
      const required = [...head.replace(/:not\([^)]*\)/g, "").matchAll(/\.([a-z-]+)/g)].map((m) => m[1])
      if (refused.some((c) => selector.includes(c))) return false
      if (!required.length) return head.replace(/:not\([^)]*\)/g, "").trim() === ":root"
      return required.every((c) => selector.includes(c))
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

  /** The colours the softer palettes do not restate. They set twenty-one tokens
      over a changed background and leave the rest where the normal palette put
      them, which is right for the Finder label colours - those stand for what
      macOS shows - and needs checking for anything the reader has to read or
      find. Measured across the four: refusal text 5.33, 5.00, 5.44 and 4.93,
      which is above the floor for text but close enough in the dark softer
      palette to be worth holding; the focus ring 7.31 down to 6.55, well past
      what a control needs; links 16.39 down to 10.61. */
  it.each(themes)("keeps a refusal readable in %s", (selector) => {
    const t = tokens(selector)
    expect(contrast(t.get("--background")!, t.get("--destructive")!)).toBeGreaterThan(4.5)
  })

  it.each(themes)("keeps the focus ring findable in %s", (selector) => {
    const t = tokens(selector)
    // 3:1 is what a control needs rather than the 4.5 a word does.
    expect(contrast(t.get("--background")!, t.get("--ring")!)).toBeGreaterThan(3)
  })

  it.each(themes)("keeps a link readable in %s", (selector) => {
    const t = tokens(selector)
    expect(contrast(t.get("--background")!, t.get("--link")!)).toBeGreaterThan(4.5)
  })

  /** A border is a quiet line on the page, so it belongs nearer the background
      than the text. Measured in the running app in the dark softer palette, it
      was oklch(0.89 0.008 85) - lighter than the body text and warm-hued, because
      the softer block sets it for the light theme and also matches a dark root,
      while the dark softer block never took it back. Table gridlines, quote bars,
      rules and field borders were all drawn brighter than the words. Checked for
      every line token, in every palette, because one leaking is the same shape as
      any of them leaking. */
  it.each(themes)("keeps its lines nearer the page than the words in %s", (selector) => {
    const t = tokens(selector)
    const page = t.get("--background")!
    const words = t.get("--foreground")!
    for (const name of ["--border", "--input", "--sidebar-border"]) {
      const line = resolve(t.get(name)!, page)
      expect(apart(line, linear(page))).toBeLessThan(apart(line, linear(words)))
    }
  })

  // Neither end: pure black on white measures 21:1 and tires the eye, and the
  // brightest text on the darkest ground blooms.
  it.each(themes)("stays away from maximum contrast in %s", (selector) => {
    const t = tokens(selector)
    expect(contrast(t.get("--background")!, t.get("--foreground")!)).toBeLessThan(18)
  })

  /** The settings panel prints these ratios beside each contrast option, and a
      number carries the authority of a measurement. They are written there by
      hand while the palette is in CSS, so nothing kept the two together: adjust
      a colour and the app goes on stating the old figure as fact.

      Read out of the option it belongs to, not looked for anywhere in the panel.
      The first version of this asked only whether the measured figure appeared
      somewhere, and that is not the same question: renaming the softer class in
      the stylesheet makes softer measure exactly what normal measures, and the
      normal row's own figure answered for it. Both rows passed while the softer
      palette had stopped existing. */
  const detailFor = (option: string) => {
    const found = settingsPanel.match(
      new RegExp(`value: "${option}"[^}]*detail: [^"}]*"([^"]+)"`),
    )
    if (!found) throw new Error(`the settings panel has no ${option} contrast option`)
    return found[1]
  }

  it.each([
    [":root", "normal", "light"],
    [":root .dark", "normal", "dark"],
    [":root .comfort-soft", "soft", "light"],
    [":root .dark .comfort-soft", "soft", "dark"],
  ])("prints what %s really measures, beside %s", (selector, option, theme) => {
    const t = tokens(selector)
    const measured = contrast(t.get("--background")!, t.get("--foreground")!).toFixed(1)

    expect(detailFor(option)).toContain(`${measured}:1 ${theme}`)

    const more = tokens(selector, raised)
    const withMore = contrast(more.get("--background")!, more.get("--foreground")!).toFixed(1)
    expect(new RegExp(`contrastRaised = \\{[^}]*${option}: "([^"]+)"`).exec(settingsPanel)?.[1]).toContain(`${withMore}:1 ${theme}`)
  })
})