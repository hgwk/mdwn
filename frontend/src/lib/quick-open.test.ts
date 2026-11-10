import { describe, expect, it } from "vitest"

import { documentsIn, QUICK_OPEN_LIMIT, rankDocuments } from "@/lib/quick-open"
import type { WorkspaceEntry } from "@/types"

const file = (relative: string) => ({
  name: relative.split("/").pop()!, path: `/w/${relative}`, relative, isDir: false, label: 0,
}) as WorkspaceEntry
const folder = (relative: string, children: WorkspaceEntry[]) => ({
  name: relative.split("/").pop()!, path: `/w/${relative}`, relative, isDir: true, label: 0, children,
}) as WorkspaceEntry

const names = (items: { relative: string }[]) => items.map((item) => item.relative)

describe("quick open", () => {
  const tree = [
    folder("notes", [file("notes/plan.md"), file("notes/meeting.md")]),
    file("note.md"),
    file("readme.md"),
  ]

  it("lists every document and no folder", () => {
    expect(names(documentsIn(tree))).toEqual(["notes/plan.md", "notes/meeting.md", "note.md", "readme.md"])
  })

  it("keeps the tree's order when nothing is typed", () => {
    expect(names(rankDocuments(documentsIn(tree), "  "))).toEqual(names(documentsIn(tree)))
  })

  it("matches characters in order, not only a contiguous run", () => {
    expect(names(rankDocuments(documentsIn(tree), "mtg"))).toEqual(["notes/meeting.md"])
  })

  it("puts a match in the name ahead of one only in the folder", () => {
    expect(names(rankDocuments(documentsIn(tree), "note"))[0]).toBe("note.md")
  })

  it("matches the folder part of a path", () => {
    expect(names(rankDocuments(documentsIn(tree), "notes/pl"))).toEqual(["notes/plan.md"])
  })

  it("ignores case", () => {
    expect(names(rankDocuments(documentsIn(tree), "README"))).toEqual(["readme.md"])
  })

  /** macOS reads names back decomposed; the field holds what was typed. */
  it("matches a decomposed Hangul name with a composed query", () => {
    const items = documentsIn([file("회의록.md".normalize("NFD"))])
    expect(rankDocuments(items, "회의")).toHaveLength(1)
  })

  it("draws no more than its limit", () => {
    const many = Array.from({ length: QUICK_OPEN_LIMIT + 10 }, (_, index) => file(`n${index}.md`))
    expect(rankDocuments(documentsIn(many), "n")).toHaveLength(QUICK_OPEN_LIMIT)
  })
})
