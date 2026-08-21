const segmenter = typeof Intl.Segmenter === "function"
  ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
  : null

/** The character palette returns user-perceived characters, many of which are
    several Unicode code points (flags, skin tones and joined family emoji). */
export function lastGrapheme(value: string): string {
  if (!value) return ""
  if (!segmenter) return [...value].at(-1) ?? ""
  return [...segmenter.segment(value)].at(-1)?.segment ?? ""
}
