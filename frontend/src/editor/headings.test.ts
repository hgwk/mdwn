// @vitest-environment jsdom
import { ensureSyntaxTree } from "@codemirror/language"
import { history, undo } from "@codemirror/commands"
import { EditorSelection, EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { describe, expect, it } from "vitest"

import { setHeading } from "@/editor/headings"
import { pressing } from "@/editor/key-press.test-support"
import { markdownWriting } from "@/editor/markdown-writing"

/** The text with the level set; ‹ › is a selection and | a caret. */
function set(level: number, marked: string, undone = false) {
  const selected = marked.includes("‹")
  const from = marked.indexOf(selected ? "‹" : "|")
  const to = selected ? marked.indexOf("›") - 1 : from
  const view = new EditorView({ state: EditorState.create({
    doc: selected ? marked.replace(/[‹›]/g, "") : marked.replace("|", ""),
    selection: EditorSelection.range(from, to), extensions: [history(), markdownWriting()],
  }) })
  ensureSyntaxTree(view.state, view.state.doc.length, 1000)
  setHeading(level)(view)
  if (undone) undo(view)
  const { head, empty } = view.state.selection.main
  const text = view.state.doc.toString()
  view.destroy()
  return empty ? `${text.slice(0, head)}|${text.slice(head)}` : text
}

describe("a heading's level", () => {
  it("is given, changed, and taken away when asked for again or for body text", () => {
    expect(set(2, "Ti|tle")).toBe("## Ti|tle")
    expect(set(3, "# Ti|tle")).toBe("### Ti|tle")
    expect(set(2, "## Ti|tle")).toBe("Ti|tle")
    expect(set(0, "#### Ti|tle")).toBe("Ti|tle")
    expect(set(0, "Ti|tle")).toBe("Ti|tle")
  })

  it("starts on an empty line, with the caret after the hashes", () => {
    expect(set(1, "|")).toBe("# |")
    expect(set(1, "- |")).toBe("- # |")
    expect(set(1, "# |")).toBe("|")
  })

  it("takes the closing hashes with it", () => {
    expect(set(3, "# T|itle #")).toBe("### T|itle ###")
    expect(set(0, "## T|itle ##  ")).toBe("T|itle")
    expect(set(0, "# # |")).toBe("|")
  })

  it("is not read from a hash that makes no heading", () => {
    expect(set(1, "#ta|g")).toBe("# #ta|g")
  })
})

describe("several lines", () => {
  it("each become a heading, without the blank ones and the line the selection only touches", () => {
    expect(set(2, "‹a\n\n# b\n›c")).toBe("## a\n\n## b\nc")
  })

  it("go back to body text only when all have the level", () => {
    expect(set(2, "‹## a\nb›")).toBe("## a\n## b")
    expect(set(2, "‹## a\n## b›")).toBe("a\nb")
  })
})

describe("where the line is", () => {
  it("keeps a quote's marks and a list's in front", () => {
    expect(set(2, "> a|")).toBe("> ## a|")
    expect(set(2, "- a|")).toBe("- ## a|")
    expect(set(2, "> 1. a|")).toBe("> 1. ## a|")
    expect(set(0, "> - ## a|")).toBe("> - a|")
  })

  it("writes an underlined title with hashes, from any of its lines", () => {
    expect(set(2, "Ti|tle\n===\n\ntext")).toBe("## Ti|tle\n\ntext")
    expect(set(3, "Title\n--|-\ntext")).toBe("### Title|\ntext")
    expect(set(1, "one\ntw|o\n===")).toBe("one\ntw|o")
    expect(set(2, "one\ntw|o\n===")).toBe("## one tw|o")
    expect(set(2, "> one\n> tw|o\n> ===")).toBe("> ## one tw|o")
    expect(set(0, "Ti|tle\n---")).toBe("Ti|tle")
    expect(set(3, "‹Title\n===\nnext›")).toBe("### Title\n### next")
  })

  it("leaves a task, code, a table, a rule, HTML and front matter as they are", () => {
    for (const text of ["- [ ] ta|sk", "```\nco|de\n```", "``|`\ncode\n```", "a\n\n**|*", "<div>\nx|\n</div>", "---\ntitle: x|\n---\n\na"]) {
      expect(set(1, text)).toBe(text)
    }
    expect(set(1, "‹# a\n\n```\ncode\n```\n\nb›")).toBe("# a\n\n```\ncode\n```\n\n# b")
    expect(set(1, "‹# a\n\n| a |\n| - |\n\nb›")).toBe("# a\n\n| a |\n| - |\n\n# b")
  })
})

it("is one step to undo", () => {
  expect(set(3, "‹one\ntwo›", true)).toBe("one\ntwo")
})

it("is on Mod-Alt and the number, and 0 for body text", () => {
  expect(pressing("Ti|tle", "Mod-Alt-3")).toBe("### Ti|tle")
  expect(pressing("### Ti|tle", "Mod-Alt-0")).toBe("Ti|tle")
})
