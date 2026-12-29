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

  /** As VS Code reads a query: each piece on its own, in whichever order. */
  it("takes words separated by spaces in any order, across name and folder", () => {
    const items = documentsIn([file("projects/alpha/plan.md"), file("projects/beta/plan.md"), file("alpha.md")])
    expect(names(rankDocuments(items, "plan alpha"))).toEqual(["projects/alpha/plan.md"])
    expect(names(rankDocuments(items, "alpha plan"))).toEqual(["projects/alpha/plan.md"])
  })

  it("scores the best place a word appears, not the first letters that fit", () => {
    const items = documentsIn([file("p-lab-a-note.md"), file("people-plan.md")])
    expect(names(rankDocuments(items, "plan"))[0]).toBe("people-plan.md")
  })

  it("puts a name that is the query ahead of one that only starts with it, however deep", () => {
    const items = documentsIn([file("planning.md"), file("work/2026/projects/plan.md")])
    expect(names(rankDocuments(items, "plan"))[0]).toBe("work/2026/projects/plan.md")
  })

  it("puts a name that starts with the query ahead of one that holds it later", () => {
    const items = documentsIn([file("a plan.md"), file("plan for the year.md")])
    expect(names(rankDocuments(items, "plan"))[0]).toBe("plan for the year.md")
  })

  it("lists equal matches by number", () => {
    const items = documentsIn([file("b10/day.md"), file("b02/day.md"), file("b1/day.md")])
    expect(names(rankDocuments(items, "day"))).toEqual(["b1/day.md", "b02/day.md", "b10/day.md"])
  })

  /** Each syllable changes as it is typed: 회 becomes 횡 before it is 회의. The
      list went empty at every such step. */
  it.each(["ㅎ", "호", "회", "횡", "회으", "회의", "회읠", "회의로", "회의록"])("keeps a Hangul name in the list while it is typed: %s", (typed) => {
    const items = documentsIn([file("회의록.md".normalize("NFD")), file("budget.md")])
    expect(names(rankDocuments(items, typed)).map((name) => name.normalize("NFC"))).toEqual(["회의록.md"])
  })

  it("takes only the syllable being typed as unfinished", () => {
    const items = documentsIn([file("강의.md")])
    expect(names(rankDocuments(items, "가의"))).toEqual([])
    expect(names(rankDocuments(items, "가 의"))).toEqual([])
  })

  it("puts a name holding the syllable typed ahead of one it might become", () => {
    const items = documentsIn([file("강의.md"), file("휴가 계획.md")])
    expect(names(rankDocuments(items, "가"))).toEqual(["휴가 계획.md", "강의.md"])
  })
})
