// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { useFavorites } from "@/hooks/use-favorites"

const root = "/notes"
const identity = "workspace-inode-sha"
const key = `mdwn.favorites.v2:${identity}`
const legacyKey = `mdwn.favorites.v1:${root}`

/** Stars are the reader's own curation, and they were stored under the workspace's
    path with absolute paths inside. Measured in the app: renaming the workspace
    folder in Finder and opening it again lost every one of them silently, and the
    old key sat in storage holding paths that no longer existed. A folder's
    identity - its device and inode - does not change when it is renamed, and
    neither does a path relative to it. */
describe("favourites across a renamed workspace folder", () => {
  beforeEach(() => localStorage.clear())

  it("keeps its stars when the workspace folder is renamed", () => {
    const first = renderHook(() => useFavorites(root, identity))
    act(() => first.result.current.toggle(`${root}/one.md`))
    expect(first.result.current.pathSet.has(`${root}/one.md`)).toBe(true)

    const renamed = renderHook(() => useFavorites("/archive/notes-2026", identity))

    expect(renamed.result.current.pathSet.has("/archive/notes-2026/one.md")).toBe(true)
  })

  it("stores what it can carry: the identity as the key, and relative paths", () => {
    const view = renderHook(() => useFavorites(root, identity))

    act(() => view.result.current.toggle(`${root}/folder/deep.md`))

    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(["folder/deep.md"])
  })

  it("keeps a different workspace's stars apart", () => {
    const mine = renderHook(() => useFavorites(root, identity))
    act(() => mine.result.current.toggle(`${root}/one.md`))

    const other = renderHook(() => useFavorites("/other", "another-inode"))

    expect(other.result.current.pathSet.size).toBe(0)
  })

  /** Stars written by the version that keyed on the path are adopted once, so
      upgrading does not throw away what a reader had already collected. */
  it("adopts stars left by the earlier path-keyed storage", () => {
    localStorage.setItem(legacyKey, JSON.stringify([`${root}/one.md`, `${root}/folder/deep.md`]))

    const view = renderHook(() => useFavorites(root, identity))

    expect(view.result.current.pathSet.has(`${root}/one.md`)).toBe(true)
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(["one.md", "folder/deep.md"])
    expect(localStorage.getItem(legacyKey)).toBeNull()
  })

  it("survives a stored value that is not a list of paths", () => {
    localStorage.setItem(key, '[1, null, {"a": 1}, "one.md", true]')

    const view = renderHook(() => useFavorites(root, identity))

    expect([...view.result.current.pathSet]).toEqual([`${root}/one.md`])
  })

  it("falls back to the path when the workspace has no identity", () => {
    const view = renderHook(() => useFavorites(root, ""))

    act(() => view.result.current.toggle(`${root}/one.md`))

    expect(view.result.current.pathSet.has(`${root}/one.md`)).toBe(true)
  })

  it("stores and restores favourites from a Windows workspace", () => {
    const windowsRoot = "C:\\Notes"
    const view = renderHook(() => useFavorites(windowsRoot, identity))

    act(() => view.result.current.toggle("c:\\notes\\Folder\\one.md"))

    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(["Folder/one.md"])
    expect(view.result.current.pathSet.has("C:\\Notes\\Folder\\one.md")).toBe(true)
  })
})
