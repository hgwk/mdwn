/** A name shown back to the reader is their own text and has no length. In the
    running app a 240 character name made the trash prompt's title run 1515px past
    the dialog and off the window, leaving neither button on screen. The Go
    refusals already shorten a name for the same reason (entryRefusal); this is
    that rule for the interface, and it counts characters rather than bytes so a
    Korean name is not cut through a glyph. */
const limit = 48

export function shortenName(name: string): string {
  const glyphs = [...name]
  if (glyphs.length <= limit) return name
  return glyphs.slice(0, limit).join("") + "…"
}
