// @vitest-environment jsdom
import { history, undo } from "@codemirror/commands"
import { ensureSyntaxTree } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { describe, expect, it } from "vitest"

import { markdownWriting } from "@/editor/markdown-writing"
import { insideTable, tableCommands } from "@/editor/table-edit"

function editing(marked: string, ...commands: string[]) {
  // A line break is one position, whatever the file writes it as.
  const at = marked.slice(0, marked.indexOf("¦")).replace(/\r\n/g, "\n").length
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc: marked.replace("¦", ""), selection: { anchor: at }, extensions: [history(), markdownWriting(), marked.includes("\r\n") ? EditorState.lineSeparator.of("\r\n") : []] }),
  })
  for (const command of commands) {
    ensureSyntaxTree(view.state, view.state.doc.length, 1000)
    if (command === "undo") undo(view)
    else tableCommands.find((entry) => entry.command === command)!.run(view)
  }
  const { head } = view.state.selection.main
  // As it goes to disk, with the file's own line breaks.
  const text = view.state.sliceDoc(0, head) + "¦" + view.state.sliceDoc(head)
  view.destroy()
  return text
}

const table = "| a | b |\n| --- | --- |\n| 1¦ | 2 |\n| 3 | 4 |"

describe("rows", () => {
  it("go in above and below the caret's", () => {
    expect(editing(table, "table-row-above")).toBe("| a | b |\n| --- | --- |\n| ¦ |  |\n| 1 | 2 |\n| 3 | 4 |")
    expect(editing(table, "table-row-below")).toBe("| a | b |\n| --- | --- |\n| 1 | 2 |\n| ¦ |  |\n| 3 | 4 |")
  })

  it("go in under the header, or take its place", () => {
    const header = "| a | b¦ |\n| --- | --- |\n| 1 | 2 |"
    expect(editing(header, "table-row-below")).toBe("| a | b |\n| --- | --- |\n|  | ¦ |\n| 1 | 2 |")
    expect(editing(header, "table-row-above")).toBe("|  | ¦ |\n| --- | --- |\n| a | b |\n| 1 | 2 |")
  })

  it("are deleted, the next one becoming the header when it was that", () => {
    expect(editing(table, "table-delete-row")).toBe("| a | b |\n| --- | --- |\n| ¦3 | 4 |")
    expect(editing("| a¦ | b |\n| --- | --- |\n| 1 | 2 |", "table-delete-row")).toBe("| ¦1 | 2 |\n| --- | --- |")
    expect(editing("x\n\n| a¦ |\n| --- |\n\ny", "table-delete-row")).toBe("x\n\n¦\n\ny")
  })
})

describe("columns", () => {
  it("go in before and after the caret's", () => {
    expect(editing(table, "table-column-before")).toBe("|  | a | b |\n| --- | --- | --- |\n| ¦ | 1 | 2 |\n|  | 3 | 4 |")
    expect(editing(table, "table-column-after")).toBe("| a |  | b |\n| --- | --- | --- |\n| 1 | ¦ | 2 |\n| 3 |  | 4 |")
  })

  it("are deleted", () => {
    expect(editing(table, "table-delete-column")).toBe("| b |\n| --- |\n| ¦2 |\n| 4 |")
    expect(editing("| a¦ |\n| --- |\n| 1 |", "table-delete-column")).toBe("¦")
  })

  it("are aligned, and not aligned when asked for the same again", () => {
    expect(editing(table, "table-align-right")).toBe("| a | b |\n| ---: | --- |\n| 1¦ | 2 |\n| 3 | 4 |")
    expect(editing(table, "table-align-center")).toBe("| a | b |\n| :---: | --- |\n| 1¦ | 2 |\n| 3 | 4 |")
    expect(editing(table, "table-align-right", "table-align-left")).toBe("| a | b |\n| :--- | --- |\n| 1¦ | 2 |\n| 3 | 4 |")
    expect(editing(table, "table-align-right", "table-align-right")).toBe(table)
  })

  it("count a row short of cells, an escaped pipe and a table without outer pipes", () => {
    expect(editing("| a | b |\n| - | - |\n| 1 |\n| x\\|y | ¦z |", "table-column-after")).toBe("| a | b |  |\n| - | - | --- |\n| 1 |\n| x\\|y | z | ¦ |")
    expect(editing("a | b¦\n--- | ---\n1 | 2", "table-delete-column")).toBe("|¦a |\n|--- |\n|1 |")
  })
})

describe("where the table is", () => {
  it("may be a list item, whose mark stays", () => {
    const listed = "- | a | b |\n  | --- | --- |\n  | 1¦ | 2 |"
    expect(editing(listed, "table-row-below")).toBe("- | a | b |\n  | --- | --- |\n  | 1 | 2 |\n  | ¦ |  |")
    expect(editing(listed, "table-column-before")).toBe("- |  | a | b |\n  | --- | --- | --- |\n  | ¦ | 1 | 2 |")
    expect(editing("- | a¦ |\n  | --- |\n  | 1 |", "table-delete-row")).toBe("- | ¦1 |\n  | --- |")
  })

  it("may be a quote, in a list too", () => {
    expect(editing("> | a¦ |\n> | --- |\n> | 1 |", "table-row-below")).toBe("> | a |\n> | --- |\n> | ¦ |\n> | 1 |")
    expect(editing("- x\n  > | a¦ |\n  > | --- |", "table-row-below")).toBe("- x\n  > | a |\n  > | --- |\n  > | ¦ |")
  })

  it("may be a file with Windows line breaks", () => {
    expect(editing("t\r\n\r\n| a |\r\n| --- |\r\n| 1¦ |\r\n", "table-row-below")).toBe("t\r\n\r\n| a |\r\n| --- |\r\n| 1 |\r\n| ¦ |\r\n")
  })
})

it("is one step to undo", () => {
  expect(editing(table, "table-column-after", "undo")).toBe(table)
})

it("knows a table from other text", () => {
  const at = (doc: string, pos: number) => insideTable(EditorState.create({ doc, selection: { anchor: pos }, extensions: markdownWriting() }))
  expect(at("x\n\n| a |\n| - |", 0)).toBe(false)
  expect(at("x\n\n| a |\n| - |", 3)).toBe(true)
  expect(editing("te¦xt", "table-row-below")).toBe("te¦xt")
})
