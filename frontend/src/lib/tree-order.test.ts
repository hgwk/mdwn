import { describe, expect, it } from "vitest"

import { inOrder } from "@/lib/tree-order"
import type { WorkspaceEntry } from "@/types"

const file = (name: string, modified?: number) => ({ path: name, name, relative: name, isDir: false, label: 0, modified }) as WorkspaceEntry
const folder = (name: string, children: WorkspaceEntry[]) => ({ ...file(name), isDir: true, children }) as WorkspaceEntry
const names = (entries: WorkspaceEntry[]): unknown[] => entries.map((entry) => entry.children ? [entry.name, names(entry.children)] : entry.name)

describe("the order of the tree", () => {
  const tree = [folder("a", [file("a1", 1), file("a2", 2)]), folder("b", []), file("c", 5), file("d", 9), file("e", 5), file("f")]

  it("puts the newest document first in each folder, folders staying first by name", () => {
    expect(names(inOrder(tree, "modified"))).toEqual([["a", ["a2", "a1"]], ["b", []], "d", "c", "e", "f"])
  })

  it("leaves the listing alone by name", () => {
    expect(inOrder(tree, "name")).toBe(tree)
    expect(names(tree)[0]).toEqual(["a", ["a1", "a2"]])
  })

  it("gives a folder that did not change the same objects, so its rows are not drawn again", () => {
    const first = inOrder(tree, "modified")
    const next = inOrder([...tree, file("g", 10)], "modified")
    expect(names(next).slice(2)).toEqual(["g", "d", "c", "e", "f"])
    expect(next[0]).toBe(first[0])
  })
})
