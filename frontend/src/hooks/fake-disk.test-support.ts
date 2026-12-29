import { act, renderHook } from "@testing-library/react"
import { vi } from "vitest"

import { bindings, openedWorkspace } from "./use-workspace.test-support"

const { useWorkspace } = await import("@/hooks/use-workspace")

interface DiskFile { content: string; identity: string }
/** A disk the bindings read and write, with the backend's own refusals. */
export let disk: Record<string, DiskFile>
export let writes: string[]
let nextIdentity: number
const versionOf = (content: string) => `v:${content}`
const nameOf = (path: string) => path.split("/").pop()!
const documentAt = (path: string) => ({
  path, name: nameOf(path), content: disk[path].content, version: versionOf(disk[path].content),
  identity: disk[path].identity, readOnly: false,
})
const gone = (path: string) => new Error(`"${nameOf(path)}" is no longer in this workspace`)
const listing = () => ({
  path: "/w", name: "w", identity: "root",
  tree: Object.keys(disk).map((path) => ({
    name: nameOf(path), path, relative: path.slice(3), isDir: false, label: 0, identity: disk[path].identity,
  })),
})

function useFakeDisk(files: Record<string, string>) {
  nextIdentity = 0
  writes = []
  disk = Object.fromEntries(Object.entries(files).map(([path, content]) => [path, { content, identity: `id-${++nextIdentity}` }]))
  bindings.RefreshWorkspace.mockImplementation(async () => listing())
  bindings.ReadDocument.mockImplementation(async (path: string) => {
    if (!disk[path]) throw gone(path)
    return documentAt(path)
  })
  bindings.SaveDocument.mockImplementation(async (path: string, content: string, version: string, identity: string) => {
    const there = disk[path]
    if (!there && version) throw new Error(`"${nameOf(path)}" is no longer on disk`)
    if (there && (there.identity !== identity || versionOf(there.content) !== version)) {
      throw new Error(`"${nameOf(path)}" changed on disk since it was opened`)
    }
    disk[path] = { content, identity: `id-${++nextIdentity}` }
    writes.push(path)
    return documentAt(path)
  })
}

export const moveOnDisk = (from: string, to: string) => { disk[to] = disk[from]; delete disk[from] }

export async function open(files: Record<string, string>, ...paths: string[]) {
  useFakeDisk(files)
  const snapshot = listing()
  bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(snapshot))
  bindings.ReopenWorkspace.mockResolvedValue(snapshot)
  const view = renderHook(() => useWorkspace())
  await act(async () => { await view.result.current.openWorkspace() })
  for (const path of paths) await act(async () => { await view.result.current.openDocument(path) })
  return view
}

/** The window coming back into focus, which compares everything with the disk. */
export async function look() {
  await act(async () => {
    window.dispatchEvent(new Event("focus"))
    await vi.advanceTimersByTimeAsync(0)
  })
}
export const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
