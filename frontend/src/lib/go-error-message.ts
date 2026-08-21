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

export function displayErrorMessage(cause: unknown): string {
  return String(cause).replace(/^Error:\s*/, "").trim()
}
