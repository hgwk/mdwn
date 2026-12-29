// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { useFavorites } from "@/hooks/use-favorites"
import type { WorkspaceEntry } from "@/types"

const entry = (relative: string, identity: string, extra: object = {}) => ({
  name: relative.split("/").pop(), path: `/w/${relative}`, relative, isDir: false, label: 0,
  identity, created: `made-${identity}`, ...extra,
}) as WorkspaceEntry
const folder = (relative: string, identity: string, children: WorkspaceEntry[]) =>
  entry(relative, identity, { isDir: true, children })

/** What is starred after the folder goes from one listing to the next. */
function after(before: WorkspaceEntry[], next: WorkspaceEntry[], ...starred: string[]) {
  const view = renderHook(({ tree }) => useFavorites("/w", "root", tree), { initialProps: { tree: before } })
  act(() => { for (const path of starred) view.result.current.toggle(`/w/${path}`) })
  view.rerender({ tree: next })
  expect(JSON.parse(localStorage.getItem("mdwn.favorites.v2:root")!)).toEqual(view.result.current.paths)
  return view.result.current.paths
}

describe("stars on what another program renames or moves", () => {
  beforeEach(() => localStorage.clear())
  afterEach(cleanup)

  it("follow a document into another folder", () => {
    expect(after([entry("a.md", "1"), folder("d", "2", [])], [folder("d", "2", [entry("d/b.md", "1")])], "a.md"))
      .toEqual(["d/b.md"])
  })

  it("follow a folder, with those on what is inside it", () => {
    expect(after(
      [folder("d", "2", [entry("d/a.md", "1")])], [folder("e", "2", [entry("e/a.md", "1")])], "d", "d/a.md",
    )).toEqual(["e", "e/a.md"])
  })

  it.each([
    ["it was deleted", [entry("b.md", "9")]],
    ["a new file was given its identity", [entry("b.md", "1", { created: "later" })]],
    ["the system does not say when it was made", [entry("b.md", "1", { created: undefined })]],
    ["two names have its identity", [entry("b.md", "1"), entry("c.md", "1")]],
    ["a folder has its identity", [entry("b", "1", { isDir: true })]],
    ["another file took its place", [entry("a.md", "9"), entry("a.bak.md", "1")]],
  ])("stay where they are when %s", (_, next) => {
    expect(after([entry("a.md", "1")], next, "a.md")).toEqual(["a.md"])
  })

  it("stay with their names when two files swap them", () => {
    expect(after([entry("a.md", "1"), entry("b.md", "2")], [entry("a.md", "2"), entry("b.md", "1")], "a.md")).toEqual(["a.md"])
  })

  it("become one when a starred file is renamed over another", () => {
    expect(after([entry("a.md", "1"), entry("b.md", "2")], [entry("b.md", "1")], "a.md", "b.md")).toEqual(["b.md"])
  })

  it("are not compared across folders", () => {
    const view = renderHook(({ path, tree }) => useFavorites(path, "same", tree), {
      initialProps: { path: "/w", tree: [entry("a.md", "1")] },
    })
    act(() => view.result.current.toggle("/w/a.md"))
    view.rerender({ path: "/x", tree: [entry("b.md", "1", { path: "/x/b.md" })] })
    expect(view.result.current.paths).toEqual(["a.md"])
  })
})
