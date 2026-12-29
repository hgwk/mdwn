// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { forceParsing } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { GFM, type MarkdownExtension } from "@lezer/markdown"
import { afterEach, describe, expect, it } from "vitest"

import { linkTargetAt } from "@/editor/link-click"
import { livePreview } from "@/editor/live-preview"
import { markdownSyntax } from "@/editor/markdown-syntax"

/** Where what the preview showed was not what the CommonMark and GFM
    specifications say the text reads as. The caret is on a line above. */
let view: EditorView | null = null
afterEach(() => {
  view?.destroy()
  view = null
})

function show(doc: string, caret = 0, syntax: MarkdownExtension = [GFM]) {
  view?.destroy()
  const text = `caret\n\n${doc}`
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc: text, selection: { anchor: caret }, extensions: [markdown({ extensions: syntax }), livePreview()] }),
  })
  // The first parse stops after 20ms, which a busy machine can run past.
  forceParsing(view, text.length, 5000)
  return view
}

const lines = (editor: EditorView) => [...editor.contentDOM.querySelectorAll(".cm-line")].slice(2).map((line) => line.textContent)
const links = (editor: EditorView) => [...editor.contentDOM.querySelectorAll(".cm-md-link")].map((link) => link.textContent)
const target = (editor: EditorView, word: string) => linkTargetAt(editor.state, editor.state.doc.toString().indexOf(word))

describe("an address inside a link's words", () => {
  it("stays in view when it is the words", () => {
    const editor = show("[https://a.com](https://b.com)")

    expect(lines(editor)).toEqual(["https://a.com"])
    expect(target(editor, "https://a.com")).toBe("https://b.com")
  })

  it("stays in view in brackets that are not a link, and is a link itself", () => {
    const editor = show("[see https://a.com]")

    expect(lines(editor)).toEqual(["[see https://a.com]"])
    expect(links(editor)).toEqual(["https://a.com"])
    expect(target(editor, "https://a.com")).toBe("https://a.com")
    expect(target(editor, "see")).toBeNull()
  })
})

describe("text in brackets that are not a link", () => {
  it("is drawn as it would be outside them", () => {
    const editor = show("[**bold** and `code` \\*]")

    expect(lines(editor)).toEqual(["[bold and code *]"])
    expect(editor.contentDOM.querySelector(".cm-md-strong")?.textContent).toBe("bold")
  })
})

describe("a line broken by a backslash", () => {
  it("does not show the backslash off the caret's line", () => {
    expect(lines(show("one\\\ntwo"))).toEqual(["one", "two"])
    expect(lines(show("one\\\ntwo", 8))).toEqual(["one\\", "two"])
  })
})

describe("a character written by its HTML name or number", () => {
  it.each([
    ["&copy; 2024 &lt;x&gt;", "© 2024 <x>"],
    ["a&nbsp;b &#35; &#x41;", "a\u00a0b # A"],
    ["`&copy;` and &nosuchname;", "&copy; and &nosuchname;"],
  ])("is drawn as the character: %s", (written, drawn) => {
    const editor = show(written)

    expect(lines(editor)).toEqual([drawn])
    expect(editor.state.doc.toString()).toContain(written)
  })

  it("shows as written on the caret's line", () => {
    expect(lines(show("&copy; 2024", 8))).toEqual(["&copy; 2024"])
  })

  it("is the character in an address too, as an escaped one is", () => {
    expect(target(show("[a](https://a.com/?b=1&amp;c=2)"), "a]")).toBe("https://a.com/?b=1&c=2")
    expect(target(show("[a](notes\\_1.md)"), "a]")).toBe("notes_1.md")
  })
})

describe("a picture's description", () => {
  it("is its words, without their marks", () => {
    const editor = show("![a **b** `c` [d](e) \\*](https://a.com/x.png)")

    expect(editor.contentDOM.querySelector("img.cm-md-image")?.getAttribute("alt")).toBe("a b c d *")
  })
})

describe("the definition of a reference", () => {
  it.each([
    ["its address on the next line", "[foo]:\n/url\n\n[foo]"],
    ["its title on the next line", "[foo]: /url\n  'the title'\n\n[foo]"],
    ["a label over two lines", "[foo\nbar]: /url\n\n[foo bar]"],
    ["an escaped quote in its title", '[foo]: /url "a\\"b"\n\n[foo]'],
    ["another right above it", "[bar]: /other\n[foo]: /url\n\n[foo]"],
    ["a heading right above it", "# Links\n[foo]: /url\n\n[foo]"],
  ])("is read with %s", (_what, doc) => {
    const editor = show(doc)

    expect(linkTargetAt(editor.state, editor.state.doc.length - 2)).toBe("/url")
  })

  it("is not read in the middle of a paragraph", () => {
    expect(lines(show("Foo\n[bar]: /baz\n\n[bar]"))).toEqual(["Foo", "[bar]: /baz", "", "[bar]"])
  })

  it("is read again when the line under it, or the paragraph above it, changes", () => {
    const editor = show("[foo]:\n/a\n\n[foo]")
    const at = (text: string) => editor.state.doc.toString().indexOf(text)
    const followed = () => linkTargetAt(editor.state, editor.state.doc.length - 2)

    editor.dispatch({ changes: { from: at("/a") + 2, insert: "b" } })
    expect(followed()).toBe("/ab")
    editor.dispatch({ changes: { from: at("[foo]:") - 1, insert: "text" } })
    expect(followed()).toBeNull()
  })
})

describe("a heading underlined after more than one line", () => {
  it("is a heading in all of its lines, and not in its underline", () => {
    const editor = show("Foo *bar\nbaz* qux\n---\n\nafter")
    const words = [...editor.contentDOM.querySelectorAll(".cm-md-heading-2")].map((each) => each.textContent).join("")

    expect(words).toBe("Foo barbaz qux")
  })
})

describe("brackets among a link's words", () => {
  it.each([
    ["[[1]](https://a.com)", "[1]"],
    ["[Fix [bug] in x](https://a.com)", "Fix [bug] in x"],
    ["[a [b [c]] d](https://a.com)", "a [b [c]] d"],
    ["![x] [see [**b** `]`]](https://a.com)", "see [b ]]"],
  ])("%s is one link", (doc, words) => {
    const editor = show(doc, 0, markdownSyntax)

    expect(links(editor).join("")).toBe(words)
    expect(target(editor, "](https") ).toBe("https://a.com")
  })

  it.each([
    ["[a [b](https://b.com) c](/a)", "b"],
    ["[x] and [y](https://a.com)", "y"],
    ["[not [a] link]", ""],
  ])("%s is read as before", (doc, words) => {
    expect(links(show(doc, 0, markdownSyntax)).join("")).toBe(words)
  })
})

describe("a footnote's note", () => {
  const classes = (editor: EditorView, words: string) =>
    [...editor.contentDOM.querySelectorAll(".cm-line")].find((line) => line.textContent!.includes(words))!.className

  it("goes on in the paragraphs set in under it, which are not code", () => {
    const editor = show("[^1]: First.\n[^2]: Second.\n\n    More **words**.\n\n        code\n\nAfter.\n\n    code too", 0, markdownSyntax)

    expect(classes(editor, "More words.")).not.toContain("cm-md-codeblock")
    expect(classes(editor, "        code")).toContain("cm-md-codeblock")
    expect(classes(editor, "code too")).toContain("cm-md-codeblock")
  })

  it("is read as text, with an address in it a link", () => {
    const editor = show("Said.[^1]\n\n[^1]: https://a.com and *so on*\nto here", 0, markdownSyntax)

    expect(links(editor)).toEqual(["https://a.com"])
    expect(editor.contentDOM.querySelector(".cm-md-emphasis")?.textContent).toBe("so on")
  })

  it("can be cited at the start of a paragraph, or shown in code", () => {
    const editor = show("[^1] says\n\n    [^1]: no\n\n    note", 0, markdownSyntax)

    expect(classes(editor, "    note")).toContain("cm-md-codeblock")
  })
})
