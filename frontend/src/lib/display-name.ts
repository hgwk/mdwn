import { t } from "@/lib/i18n"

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

/** A document's name is a workspace-relative path, so the identifying part is the
    end: a document 120/120/200 characters deep made the read-only banner 515
    characters over four lines in the running app, and shortening from the front
    would have thrown away the file name. */
export function shortenPath(path: string): string {
  const glyphs = [...path]
  if (glyphs.length <= limit) return path
  return "…" + glyphs.slice(glyphs.length - limit).join("")
}

/** A failed save can leave many tabs dirty at once. The prompt needs enough
    names to identify the set without growing beyond the window. */
export function summarizeNames(names: readonly string[], shown = 3, shorten = shortenName): string {
  const visible = names.slice(0, shown).map(shorten)
  const remainder = names.length - visible.length
  return remainder > 0 ? t("{names}, and {count} more", { names: visible.join(", "), count: remainder }) : visible.join(", ")
}
