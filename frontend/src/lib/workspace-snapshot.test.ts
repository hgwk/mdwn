import { describe, expect, it } from "vitest"

import { patchWorkspaceEntryIdentity } from "@/lib/workspace-snapshot"
import type { WorkspaceEntry, WorkspaceSnapshot } from "@/types"

const leaf = { path: "/w/a/note.md", name: "note.md", isDir: false, identity: "old" } as WorkspaceEntry
const folder = { path: "/w/a", name: "a", isDir: true, identity: "folder", children: [leaf] } as WorkspaceEntry
const other = { path: "/w/other.md", name: "other.md", isDir: false, identity: "other" } as WorkspaceEntry
const snapshot = { path: "/w", name: "w", tree: [folder, other] } as WorkspaceSnapshot

describe("patchWorkspaceEntryIdentity", () => {
  it("clones only the branch whose identity changed", () => {
    const next = patchWorkspaceEntryIdentity(snapshot, leaf.path, "current")

    expect(next).not.toBe(snapshot)
    expect(next.tree[0]).not.toBe(folder)
    expect(next.tree[0].children?.[0]).toMatchObject({ identity: "current" })
    expect(next.tree[1]).toBe(other)
    expect(snapshot.tree[0].children?.[0]?.identity).toBe("old")
  })

  it("returns the same snapshot for empty, missing, or unchanged identities", () => {
    expect(patchWorkspaceEntryIdentity(snapshot, leaf.path, "")).toBe(snapshot)
    expect(patchWorkspaceEntryIdentity(snapshot, "/w/missing.md", "new")).toBe(snapshot)
    expect(patchWorkspaceEntryIdentity(snapshot, leaf.path, "old")).toBe(snapshot)
  })
})
