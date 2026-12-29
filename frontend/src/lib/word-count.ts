/** Writing systems that put no space between words, where each character is
    counted as one, the way Obsidian and most editors count them. */
const unspaced = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}"
const word = new RegExp(`[${unspaced}]|[^\\s${unspaced}]*[\\p{L}\\p{N}][^\\s${unspaced}]*`, "gu")

export interface TextCount {
  words: number
  characters: number
}

/**
 * Words and characters as the footer reports them.
 *
 * A word is a run between spaces that holds a letter or a digit, so Markdown's
 * own marks - a heading's hashes, a list's dash, a task's box - are not counted
 * as words while a Korean phrase counts by its spaced units. Characters are what
 * a reader would call one, near enough: an emoji is one, and line breaks are
 * not counted.
 *
 * A regular expression rather than Intl.Segmenter, which was measured at 94ms on
 * a 1MB document against 21ms for this - and this runs as the document changes.
 */
export function countText(text: string): TextCount {
  let words = 0
  word.lastIndex = 0
  while (word.exec(text)) words += 1
  let characters = 0
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    // The second half of a surrogate pair belongs to the character before it.
    if (code === 10 || code === 13 || (code >= 0xdc00 && code <= 0xdfff)) continue
    characters += 1
  }
  return { words, characters }
}

/** The same count, stopping after every piece of about this many characters, so
    a long document can be counted between the reader's keys. */
export function* countInPieces(text: string, size: number): Generator<void, TextCount> {
  const total = { words: 0, characters: 0 }
  const space = /\s/g
  for (let from = 0; from < text.length;) {
    // Between words, which a cut elsewhere would count twice.
    space.lastIndex = from + size
    const to = space.exec(text)?.index ?? text.length
    const { words, characters } = countText(text.slice(from, to))
    total.words += words
    total.characters += characters
    from = to
    yield
  }
  return total
}
