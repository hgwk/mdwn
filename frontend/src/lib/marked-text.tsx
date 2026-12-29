import type { ReactNode } from "react"

export interface MatchOptions {
  matchCase: boolean
  wholeWord: boolean
}

/** What a word is made of, as the search in the backend has it. */
const inWord = "[\\p{L}\\p{N}\\p{M}_]"
const startsInWord = new RegExp(`^${inWord}`, "u")
const endsInWord = new RegExp(`${inWord}$`, "u")

/** The text with each place the words appear marked, found as the search found
    them: with the same options, and as one run rather than word by word. */
export function markedText(text: string, words: string, { matchCase, wholeWord }: MatchOptions): ReactNode {
  const wanted = words.trim().normalize("NFC")
  if (!wanted) return text
  const before = wholeWord && startsInWord.test(wanted) ? `(?<!${inWord})` : ""
  const after = wholeWord && endsInWord.test(wanted) ? `(?!${inWord})` : ""
  // Split on a captured group, so every second piece is a match.
  const pieces = text.split(new RegExp(
    `${before}(${wanted.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&")})${after}`, matchCase ? "gu" : "giu"))
  return pieces.map((piece, index) => index % 2
    ? <mark key={index} className="bg-transparent font-semibold text-inherit underline underline-offset-2">{piece}</mark>
    : piece)
}
