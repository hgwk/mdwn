// @vitest-environment jsdom
import { CompletionContext } from "@codemirror/autocomplete"
import { markdown } from "@codemirror/lang-markdown"
import { ensureSyntaxTree } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { describe, expect, it } from "vitest"

import { documentLocation } from "@/editor/document-location"
import { hrefBetween, targets } from "@/editor/link-completion"
import type { WorkspaceEntry } from "@/types"

const file = (relative: string) => ({ name: relative.split("/").pop()!, path: `/w/${relative}`, relative, isDir: false, label: 0 }) as WorkspaceEntry
const tree = [file("todo.md"), { name: "notes", path: "/w/notes", relative: "notes", isDir: true, label: 0, children: [file("notes/day.md"), file("notes/big plan.md")] } as WorkspaceEntry]

describe("the link between two documents", () => {
  it("climbs only as far as the folders they do not share", () => {
    expect(hrefBetween(["notes", "day.md"], ["todo.md"])).toBe("../todo.md")
    expect(hrefBetween(["todo.md"], ["notes", "day.md"])).toBe("notes/day.md")
    expect(hrefBetween(["notes", "day.md"], ["notes", "big plan.md"])).toBe("big%20plan.md")
  })
})

describe("completing a link's target", () => {
  const complete = (doc: string) => {
    const state = EditorState.create({
      doc,
      extensions: [markdown(), documentLocation.of({ workspacePath: "/w", documentPath: "/w/notes/day.md" })],
    })
    ensureSyntaxTree(state, doc.length)
    return targets(new CompletionContext(state, doc.length, false), tree)
  }

  it("offers every other document after \"](\", as a path from this one", () => {
    const result = complete("see [plan](bi")

    expect(result?.from).toBe("see [plan](".length)
    expect(result?.options.map((option) => option.label)).toEqual(["../todo.md", "big%20plan.md"])
  })

  it("offers this document's headings after \"](#\"", () => {
    const result = complete("# Plan\n\n## Next steps\n\nsee [it](#")

    expect(result?.options.map((option) => option.label)).toEqual(["#plan", "#next-steps"])
  })

  it("asks again when a \"#\" follows the file list", () => {
    const files = complete("see [x](n")
    expect(files?.validFor instanceof RegExp && files.validFor.test("#")).toBe(false)
  })

  it("stays out of the way anywhere else", () => {
    expect(complete("just text (bi")).toBeNull()
    expect(complete("[done](day.md) more")).toBeNull()
    expect(complete("[x](")).toBeNull()
    expect(complete("```\nhandlers[name](a")).toBeNull()
  })
})
