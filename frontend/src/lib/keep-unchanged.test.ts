import { describe, expect, it } from "vitest"

import { keepUnchanged } from "@/lib/keep-unchanged"
import type { WorkspaceEntry, WorkspaceSnapshot } from "@/types"

const file = (path: string, identity = path) => ({ path, name: path, relative: path, isDir: false, label: 0, identity }) as WorkspaceEntry
const folder = (path: string, children?: WorkspaceEntry[]) => ({ ...file(path), isDir: true, children }) as WorkspaceEntry
const listing = (tree: WorkspaceEntry[], more = {}) => ({ path: "/w", name: "w", tree, ...more }) as WorkspaceSnapshot
const again = <T,>(value: T): T => JSON.parse(JSON.stringify(value))

describe("a listing read again", () => {
  const before = listing([folder("a", [file("a/1"), file("a/2")]), folder("b", [file("b/1")]), file("c")])

  it("is the one already held when nothing changed", () => {
    expect(keepUnchanged(before, again(before))).toBe(before)
  })

  it("is new only along the way to what changed", () => {
    const next = again(before)
    next.tree[0].children!.splice(1, 0, file("a/new"))
    const kept = keepUnchanged(before, next)
    expect(kept).toEqual(next)
    expect(kept.tree[0]).not.toBe(before.tree[0])
    expect(kept.tree[0].children![0]).toBe(before.tree[0].children![0])
    expect(kept.tree[0].children![2]).toBe(before.tree[0].children![1])
    expect(kept.tree[1]).toBe(before.tree[1])
    expect(kept.tree[2]).toBe(before.tree[2])
  })

  it.each<[string, (next: WorkspaceSnapshot) => void]>([
    ["one replaced by another file", (next) => { next.tree[2].identity = "other" }],
    ["one with a field it did not have", (next) => { next.tree[2].created = "1" }],
    ["one gone", (next) => { next.tree.pop() }],
    ["two that changed places", (next) => { next.tree.reverse() }],
    ["a folder emptied", (next) => { delete (next.tree[1] as { children?: unknown }).children }],
    ["a count beside the tree", (next) => { next.skippedLinks = 1 }],
  ])("tells %s", (_name, change) => {
    const next = again(before)
    change(next)
    const kept = keepUnchanged(before, next)
    expect(kept).not.toBe(before)
    expect(kept).toEqual(next)
  })
})
