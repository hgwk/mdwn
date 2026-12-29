import { SearchQuery } from "@codemirror/search"
import type { EditorState } from "@codemirror/state"

import { hangulEitherWay } from "@/editor/search-hangul"

type Spec = ConstructorParameters<typeof SearchQuery>[0]
type Test = (match: string, state: EditorState, from: number, to: number) => boolean

/**
 * What the reader typed, asked as they mean it.
 *
 * CodeMirror reads "\n" and "\t" in plain words as a line break and a tab, so
 * "\nabla" and "\times" were found nowhere in a document of mathematics. Here
 * that is left to regular expressions, where a backslash says such things.
 *
 * An expression is run on the text as the file composes it, so its Hangul is
 * asked for both ways; what was typed is kept for the field to show.
 */
export function exactQuery(spec: Spec): SearchQuery {
  if (spec instanceof SearchQuery && expressions.has(spec)) return spec
  const { search, replace, caseSensitive, regexp, wholeWord } = spec
  const asked = { replace, caseSensitive, regexp, wholeWord, literal: !regexp }
  if (!regexp) return new SearchQuery({ ...asked, search, test: syllablesOf(search) })
  const query = new SearchQuery({ ...asked, search: hangulEitherWay(search) })
  expressions.set(query, search)
  return query
}

const expressions = new WeakMap<SearchQuery, string>()
/** The words as the reader typed them. */
export const typedSearch = (query: SearchQuery) => expressions.get(query) ?? query.search

const hangul = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/g
const syllables = (text: string) => (text.normalize("NFC").match(hangul) ?? []).join("")

let last: { search: string, test: Test | undefined } | null = null

/**
 * CodeMirror compares text with its letters taken apart, which finds a word
 * however a file composes it, and also found "하" inside "한". A match has to
 * hold the syllables asked for, whole.
 *
 * The last one is kept because queries are compared by the test they hold.
 */
function syllablesOf(search: string): Test | undefined {
  if (last?.search === search) return last.test
  const wanted = syllables(search)
  const test: Test | undefined = wanted
    ? (_match, state, from, to) => syllables(state.sliceDoc(from, to)) === wanted && !/[\u1160-\u11ff]/.test(state.sliceDoc(to, to + 1))
    : undefined
  last = { search, test }
  return test
}
