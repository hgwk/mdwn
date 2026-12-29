/**
 * An expression that finds Hangul whether the file writes a syllable whole or
 * as its letters, which is how macOS names and some editors leave it. Plain
 * words are compared taken apart; an expression is run on the text as it is,
 * and "한글" found nothing in a document written the other way.
 */

/** What stands for itself in an expression and has to stay so: a group's name,
    an escape, a class, and then the syllables. */
const parts = /\(\?<(?![=!])[^>]*>|\\k<[^>]*>|\\[\s\S]|\[(?:\\[\s\S]|[^\]\\])*\]|[가-힣]/g
const every = "가-힣"
const anyApart = "[\\u1100-\\u1112][\\u1161-\\u1175][\\u11a8-\\u11c2]?"

/** A syllable as its letters. One with no final must not be the start of one
    that has: "하" is not in "한". */
function apart(syllable: string): string {
  const letters = syllable.normalize("NFD")
  return letters.length === 2 ? `${letters}(?![\\u11a8-\\u11ff])` : letters
}

export function hangulEitherWay(expression: string): string {
  return expression.normalize("NFC").replace(parts, (part) => {
    if (/^[가-힣]$/.test(part)) return `(?:${part}|${apart(part)})`
    if (!part.startsWith("[")) return part
    if (part.startsWith("[^")) return part.replace(every, `${every}\\u1100-\\u11ff`)
    const others = [
      ...(part.includes(every) ? [anyApart] : []),
      ...(part.replace(/[가-힣]-[가-힣]/g, "").match(/[가-힣]/g) ?? []).map(apart),
    ]
    return others.length ? `(?:${[part, ...others].join("|")})` : part
  })
}
