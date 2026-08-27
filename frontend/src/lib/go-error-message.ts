export interface QuotedName { name: string; end: number }

const simpleEscapes: Record<string, string> = {
  a: "\u0007", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\u000b",
  "\\": "\\", '"': '"',
}

/** Go's %q is JSON-like but also permits \x, \U and octal escapes. */
export function readGoQuotedName(value: string): QuotedName | null {
  if (!value.startsWith('"')) return null
  let name = ""
  for (let index = 1; index < value.length; index += 1) {
    const character = value[index]
    if (character === '"') return { name, end: index + 1 }
    if (character !== "\\") {
      name += character
      continue
    }
    const escape = value[++index]
    if (!escape) return null
    if (escape in simpleEscapes) {
      name += simpleEscapes[escape]
      continue
    }
    const widths: Record<string, number> = { x: 2, u: 4, U: 8 }
    const width = widths[escape]
    if (width) {
      const digits = value.slice(index + 1, index + 1 + width)
      if (!new RegExp(`^[0-9a-fA-F]{${width}}$`).test(digits)) return null
      const codePoint = Number.parseInt(digits, 16)
      if (codePoint > 0x10ffff) return null
      name += String.fromCodePoint(codePoint)
      index += width
      continue
    }
    if (/[0-7]/.test(escape)) {
      const digits = escape + value.slice(index + 1, index + 3)
      if (!/^[0-7]{3}$/.test(digits)) return null
      name += String.fromCodePoint(Number.parseInt(digits, 8))
      index += 2
      continue
    }
    return null
  }
  return null
}

/**
 * The message as the backend wrote it, escapes and all.
 *
 * Go composes these with %q, so a name is quoted and anything awkward inside it
 * is escaped. The classifiers read that form, because readGoQuotedName is what
 * knows how to undo it - so they ask for this one rather than the readable one
 * below.
 */
export function rawErrorMessage(cause: unknown): string {
  return String(cause).replace(/^Error:\s*/, "").trim()
}

/**
 * The same message with the names as the reader wrote them.
 *
 * Measured in the running app on a document called he said "hi".md: trashing it
 * after it had gone from disk said `"he said \"hi\".md" is no longer in this
 * workspace` - Go's escaping, shown to the reader as though the backslashes were
 * part of their filename. A tab in a name came out as \t and a newline as \n.
 * The tool for undoing this was already here; it was only ever pointed at
 * classifying, never at showing.
 */
export function displayErrorMessage(cause: unknown): string {
  const message = rawErrorMessage(cause)
  let readable = ""
  let index = 0
  while (index < message.length) {
    if (message[index] === '"') {
      const quoted = readGoQuotedName(message.slice(index))
      if (quoted) {
        readable += `"${quoted.name}"`
        index += quoted.end
        continue
      }
    }
    readable += message[index]
    index += 1
  }
  return readable
}
