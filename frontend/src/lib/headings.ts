import { lineSeparatorOf } from "@/lib/line-breaks"

export interface Heading {
  /** 1-based, as CodeMirror numbers lines, whatever the file's line endings. */
  line: number
  level: number
  text: string
}

const atx = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/
const fence = /^ {0,3}(`{3,}|~{3,})/

/**
 * The document's headings, in order, for jumping to one.
 *
 * Read line by line rather than off CodeMirror's syntax tree, which is parsed
 * only as far as the reader has scrolled in a long file - and the heading being
 * looked for is usually the one not on screen. A "#" inside a fenced block is
 * code, not a heading, so fences are followed. Setext headings - text over a
 * line of = or - - are left out: the underline alone cannot be told from a
 * rule without parsing the paragraph above it.
 */
export function headingsIn(text: string): Heading[] {
  const found: Heading[] = []
  let open: string | null = null
  // Split the way the editor splits, on the one separator it chose: in a mixed
  // file a stray ending is a character inside a line, not a line of its own,
  // and counting it as one sent every later heading too far down.
  const lines = text.replace(/^\ufeff/, "").split(lineSeparatorOf(text))
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    const marker = fence.exec(line)?.[1]
    if (open) {
      if (marker && marker[0] === open[0] && marker.length >= open.length && !line.trim().slice(marker.length)) open = null
      continue
    }
    if (marker) { open = marker; continue }
    const heading = atx.exec(line)
    if (heading) found.push({ line: index + 1, level: heading[1].length, text: (heading[2] ?? "").trim() })
  }
  return found
}

/** Each heading with the anchor a link names it by, as GitHub spells anchors:
    lower case, punctuation dropped, spaces as hyphens, and a repeated heading
    numbered from its second occurrence. */
export function headingAnchors(text: string): (Heading & { anchor: string })[] {
  const seen = new Map<string, number>()
  return headingsIn(text).map((heading) => {
    const base = headingSlug(heading.text)
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    return { ...heading, anchor: count ? `${base}-${count}` : base }
  })
}

/** The line of the heading a link's fragment names. A Korean one may be written
    whole in one of them and as its letters in the other. */
export function headingLineFor(text: string, fragment: string): number | null {
  const wanted = fragment.toLowerCase().normalize("NFC")
  return headingAnchors(text).find((heading) => heading.anchor.normalize("NFC") === wanted)?.line ?? null
}

export function headingSlug(value: string): string {
  return value.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s+/g, "-")
}
