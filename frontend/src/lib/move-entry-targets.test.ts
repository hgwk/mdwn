import { describe, expect, it } from "vitest"

import { moveEntryTargets } from "@/lib/move-entry-targets"
import type { WorkspaceEntry, WorkspaceSnapshot } from "@/types"

const note = { name: "note.md", path: "/w/a/note.md", relative: "a/note.md", isDir: false, label: 0, identity: "note-id" } as unknown as WorkspaceEntry
const aChild = { name: "child", path: "/w/a/child", relative: "a/child", isDir: true, label: 0, identity: "a-child-id", children: [] } as unknown as WorkspaceEntry
const folderA = { name: "a", path: "/w/a", relative: "a", isDir: true, label: 0, identity: "a-id", children: [note, aChild] } as unknown as WorkspaceEntry
const bChild = { name: "child", path: "/w/b/child", relative: "b/child", isDir: true, label: 0, identity: "b-child-id", children: [] } as unknown as WorkspaceEntry
const folderB = { name: "b", path: "/w/b", relative: "b", isDir: true, label: 0, identity: "b-id", children: [bChild] } as unknown as WorkspaceEntry
const snapshot = { name: "work", path: "/w", identity: "root-id", tree: [folderA, folderB] } as unknown as WorkspaceSnapshot

describe("moveEntryTargets", () => {
  it("excludes the current parent and labels duplicate names by full path", () => {
    expect(moveEntryTargets(snapshot, note)).toEqual([
      { path: "/w", identity: "root-id", label: "work — workspace root" },
      { path: "/w/a/child", identity: "a-child-id", label: "a/child" },
      { path: "/w/b", identity: "b-id", label: "b" },
      { path: "/w/b/child", identity: "b-child-id", label: "b/child" },
    ])
  })

  it("excludes a folder itself, its descendants, and its current parent", () => {
    expect(moveEntryTargets(snapshot, folderA)).toEqual([
      { path: "/w/b", identity: "b-id", label: "b" },
      { path: "/w/b/child", identity: "b-child-id", label: "b/child" },
    ])
  })
})
