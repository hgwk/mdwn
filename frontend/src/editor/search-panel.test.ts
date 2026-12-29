// @vitest-environment jsdom
import { findNext, openSearchPanel, replaceAll, replaceNext } from "@codemirror/search"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { markdownWriting } from "@/editor/markdown-writing"

let view: EditorView
const field = (name: string) => view.dom.querySelector<HTMLInputElement>(`.cm-search input[name=${name}]`)!
const count = () => { vi.runAllTimers(); return view.dom.querySelector(".cm-search-count")!.textContent }

function find(doc: string, words: string, options: { regexp?: boolean, replace?: string } = {}) {
  view = new EditorView({ parent: document.body, state: EditorState.create({ doc, extensions: markdownWriting() }) })
  openSearchPanel(view)
  field("search").value = words
  if (options.regexp) field("re").checked = true
  if (options.replace !== undefined) field("replace").value = options.replace
  field("search").dispatchEvent(new Event("change"))
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { view.destroy(); vi.useRealTimers() })

it("finds what is in the field, though no key has been let go since it was put there", () => {
  find("old new", "old")
  field("search").value = "new"
  field("search").dispatchEvent(new Event("input"))
  field("search").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 13, bubbles: true }))
  const { from, to } = view.state.selection.main
  expect(view.state.sliceDoc(from, to)).toBe("new")
})

describe("the number of matches", () => {
  it("says how many there are, and which one is selected", () => {
    find("one two one two one", "one")
    expect(count()).toBe("3 matches")
    findNext(view)
    findNext(view)
    expect(count()).toBe("2 of 3")
    view.dispatch({ selection: { anchor: 5 } })
    expect(count()).toBe("3 matches")
  })

  it("says so when there is one, none, no question, or one that cannot be read", () => {
    find("one", "one")
    expect(count()).toBe("1 match")
    view.destroy()
    find("one", "four")
    expect(count()).toBe("No matches")
    view.destroy()
    find("one", "")
    expect(count()).toBe("")
    view.destroy()
    find("one", "(", { regexp: true })
    expect(count()).toBe("Not a valid expression")
  })

  it("follows the text as it is edited and replaced", () => {
    find("one two one two one", "one", { replace: "1" })
    view.dispatch({ changes: { from: 0, insert: "one " } })
    expect(count()).toBe("4 matches")
    findNext(view)
    replaceNext(view)
    expect(count()).toBe("1 of 3")
    replaceAll(view)
    expect(count()).toBe("No matches")
    expect(view.state.doc.toString()).toBe("1 1 two 1 two 1")
  })
})

describe("what counts as a match", () => {
  /** CodeMirror compares letters taken apart, so "하" was found in "한". */
  it("finds a Hangul syllable and not the ones that begin like it", () => {
    find("하나 한글 할일", "하")
    expect(count()).toBe("1 match")
    view.destroy()
    find("하나 한글".normalize("NFD"), "하")
    expect(count()).toBe("1 match")
    view.destroy()
    find("하 ㅎㅎ", "ㅎ")
    expect(count()).toBe("2 matches")
  })

  it("finds and replaces Hangul however the file composes it", () => {
    find("한글 문서".normalize("NFD"), "한글", { replace: "우리말" })
    expect(count()).toBe("1 match")
    replaceAll(view)
    expect(view.state.doc.toString()).toBe(`우리말 ${"문서".normalize("NFD")}`)
    view.destroy()
    find("한글 문서", "한글".normalize("NFD"))
    expect(count()).toBe("1 match")
  })

  it("still finds an accented letter by its plain one", () => {
    find("café", "cafe")
    expect(count()).toBe("1 match")
  })

  /** "\n" stood for a line break, so no TeX command that begins so was found. */
  it("reads a backslash as a backslash, except in an expression", () => {
    find("$\\nabla \\times F$", "\\nabla", { replace: "\\rho" })
    expect(count()).toBe("1 match")
    replaceAll(view)
    expect(view.state.doc.toString()).toBe("$\\rho \\times F$")
    view.destroy()
    find("a\nb", "a\\nb", { regexp: true })
    expect(count()).toBe("1 match")
  })
})

describe("an expression over Hangul the file composes the other way", () => {
  const apart = (text: string) => text.normalize("NFD")

  it("finds the words and the classes asked for", () => {
    find(apart("한글 문서 한국"), "한(글|국)", { regexp: true })
    expect(count()).toBe("2 matches")
    view.destroy()
    find(apart("하나 한글"), "하", { regexp: true })
    expect(count()).toBe("1 match")
    view.destroy()
    find(apart("한글 문서") + " abc 가나", "[가-힣]+", { regexp: true })
    expect(count()).toBe("3 matches")
    view.destroy()
    find(apart("가 나 다"), "[가다]", { regexp: true })
    expect(count()).toBe("2 matches")
  })

  it("keeps what was typed in the field, and replaces what it found", () => {
    find(`${apart("한글")} 한글`, "(한)글", { regexp: true, replace: "$1국" })
    expect(field("search").value).toBe("(한)글")
    expect(count()).toBe("2 matches")
    openSearchPanel(view)
    expect(field("search").value).toBe("(한)글")
    replaceAll(view)
    expect(view.state.doc.toString().normalize("NFC")).toBe("한국 한국")
  })

  it("leaves names, escapes and what cannot be read as they are", () => {
    find("한한 b", "(?<이름>한)\\k<이름>", { regexp: true })
    expect(count()).toBe("1 match")
    view.destroy()
    find("한", "한(", { regexp: true })
    expect(count()).toBe("Not a valid expression")
  })
})

it("selects a thousand matches, and says why it does not select more", () => {
  const select = () => view.dom.querySelector<HTMLButtonElement>(".cm-search button[name=select]")!.click()
  find("ab ".repeat(1000), "ab")
  select()
  expect(view.state.selection.ranges.length).toBe(1000)
  view.destroy()
  find("ab ".repeat(1500), "ab")
  select()
  expect(view.state.selection.ranges.length).toBe(1)
  expect(count()).toBe("1500 matches, too many to select (1000 at most)")
  findNext(view)
  expect(count()).toBe("1 of 1500")
})
