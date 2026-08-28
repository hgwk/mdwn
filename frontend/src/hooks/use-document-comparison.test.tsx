// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { useDocumentComparison } from "@/hooks/use-document-comparison"
import type { DocumentSession } from "@/types"

const session = (path: string, content = "x\n") =>
  ({ path, name: path.split("/").pop()!, content, version: "v1", dirty: false }) as DocumentSession

const three = [session("/w/alpha.md", "a\n"), session("/w/beta.md", "b\n"), session("/w/notes/beta.md", "c\n")]

/** Which open document this is, as opposed to which path it currently has. The
    app keeps one of these per open document and moves it across a rename; here
    it is a plain map the test edits the way a rename edits the real one. */
const ids = (entries: Record<string, number>) => (path: string) => entries[path]
const threeIds = ids({ "/w/alpha.md": 1, "/w/beta.md": 2, "/w/notes/beta.md": 3, "/w/brand-new.md": 4 })

describe("which two documents are being compared", () => {
  it("offers every open document except the one already in front", () => {
    const view = renderHook(() => useDocumentComparison(three, "/w/alpha.md", threeIds))

    expect(view.result.current.candidates.map((c) => c.path)).toEqual(["/w/beta.md", "/w/notes/beta.md"])
  })

  /** The same names the tab strip uses, so two documents called beta.md are told
      apart here the way they are told apart there - including the workspace
      root's own name, which is what the labeller reaches for when the shorter
      suffixes collide. */
  it("names them the way the tabs do", () => {
    const view = renderHook(() => useDocumentComparison(three, "/w/alpha.md", threeIds))

    expect(view.result.current.candidates.map((c) => c.label)).toEqual(["w/beta", "notes/beta"])
    expect(view.result.current.activeLabel).toBe("alpha")
  })

  it("compares nothing until it is asked to", () => {
    const view = renderHook(() => useDocumentComparison(three, "/w/alpha.md", threeIds))

    expect(view.result.current.comparison).toBeNull()
  })

  it("puts the active document on the left and the chosen one on the right", () => {
    const view = renderHook(() => useDocumentComparison(three, "/w/alpha.md", threeIds))

    act(() => view.result.current.compareWith("/w/notes/beta.md"))

    expect(view.result.current.comparison).toEqual({
      left: { label: "alpha", content: "a\n" },
      right: { label: "notes/beta", content: "c\n" },
    })
  })

  /** Held by path, not by index: a tab closing would move an index onto a
      different file, and comparing the wrong two documents is worse than
      comparing none. */
  it("stops when the other document is closed", () => {
    const view = renderHook(
      ({ documents }: { documents: DocumentSession[] }) => useDocumentComparison(documents, "/w/alpha.md", threeIds),
      { initialProps: { documents: three } },
    )
    act(() => view.result.current.compareWith("/w/beta.md"))
    expect(view.result.current.comparison).not.toBeNull()

    view.rerender({ documents: [three[0], three[2]] })

    expect(view.result.current.comparison).toBeNull()
  })

  // The pane draws two named documents; it must not show a pair the tab strip no
  // longer agrees with.
  it("stops when the reader moves to the document it was comparing against", () => {
    const view = renderHook(
      ({ activePath }: { activePath: string }) => useDocumentComparison(three, activePath, threeIds),
      { initialProps: { activePath: "/w/alpha.md" } },
    )
    act(() => view.result.current.compareWith("/w/beta.md"))

    view.rerender({ activePath: "/w/beta.md" })

    expect(view.result.current.comparison).toBeNull()
  })

  /** A comparison is the pair the reader chose, so it ends when they move off it
      rather than re-aiming at whatever is now in front. It used to follow the
      active document, and creating a document is a way the active document
      changes without anyone asking to compare: pressing Cmd+N while comparing
      alpha with beta turned the pane into "Comparing brand-new with beta", an
      empty column against a document, measured in the running app. */
  it("ends when the reader moves to a third document", () => {
    const view = renderHook(
      ({ activePath }: { activePath: string }) => useDocumentComparison(three, activePath, threeIds),
      { initialProps: { activePath: "/w/alpha.md" } },
    )
    act(() => view.result.current.compareWith("/w/beta.md"))
    expect(view.result.current.comparison).not.toBeNull()

    view.rerender({ activePath: "/w/notes/beta.md" })

    expect(view.result.current.comparison).toBeNull()
  })

  it("ends when a newly created document becomes the active one", () => {
    const created = { ...session("/w/brand-new.md", ""), name: "brand-new.md" }
    const view = renderHook(
      ({ documents, activePath }: { documents: DocumentSession[]; activePath: string }) =>
        useDocumentComparison(documents, activePath, threeIds),
      { initialProps: { documents: three, activePath: "/w/alpha.md" } },
    )
    act(() => view.result.current.compareWith("/w/beta.md"))

    view.rerender({ documents: [...three, created], activePath: "/w/brand-new.md" })

    expect(view.result.current.comparison).toBeNull()
  })
})

/** Renaming a document that is being compared ended the comparison. The pair was
    held by path, so a rename made one side look like a document that had left
    the open set - and it had not left, it was still open, still active, and its
    tab had already followed the new name. Measured in the running app: comparing
    right with left, then renaming left from the tree, dropped both panes and put
    the reader back in a single editor with nothing said.

    The pair is held by session id now, which is the app's own answer to "which
    open document is this, as opposed to which path it currently has" - the same
    thing the editor is keyed on so that it survives a rename. That keeps the
    property the pair was held by path for in the first place: an id is never
    handed to a different document, so a closing tab still cannot slide the
    comparison onto the wrong file. */
describe("a rename underneath a comparison", () => {
  const renamed = (from: string, to: string) => three.map(
    (document) => document.path === from
      ? ({ ...document, path: to, name: to.split("/").pop()! }) as DocumentSession
      : document,
  )

  it("keeps comparing when the other side is renamed", () => {
    const view = renderHook(
      ({ documents, active, id }) => useDocumentComparison(documents, active, id),
      { initialProps: { documents: three, active: "/w/alpha.md", id: threeIds } },
    )
    act(() => view.result.current.compareWith("/w/notes/beta.md"))
    expect(view.result.current.comparison).not.toBeNull()

    view.rerender({
      documents: renamed("/w/notes/beta.md", "/w/notes/renamed.md"),
      active: "/w/alpha.md",
      id: ids({ "/w/alpha.md": 1, "/w/beta.md": 2, "/w/notes/renamed.md": 3 }),
    })

    expect(view.result.current.comparison).toEqual({
      left: { label: "alpha", content: "a\n" },
      right: { label: "renamed", content: "c\n" },
    })
  })

  it("keeps comparing when the side in front is renamed", () => {
    const view = renderHook(
      ({ documents, active, id }) => useDocumentComparison(documents, active, id),
      { initialProps: { documents: three, active: "/w/alpha.md", id: threeIds } },
    )
    act(() => view.result.current.compareWith("/w/beta.md"))

    view.rerender({
      documents: renamed("/w/alpha.md", "/w/renamed.md"),
      active: "/w/renamed.md",
      id: ids({ "/w/renamed.md": 1, "/w/beta.md": 2, "/w/notes/beta.md": 3 }),
    })

    expect(view.result.current.comparison?.left.label).toBe("renamed")
  })

  it("still ends when a compared document is closed", () => {
    const view = renderHook(
      ({ documents, active, id }) => useDocumentComparison(documents, active, id),
      { initialProps: { documents: three, active: "/w/alpha.md", id: threeIds } },
    )
    act(() => view.result.current.compareWith("/w/beta.md"))

    view.rerender({
      documents: [three[0], three[2]],
      active: "/w/alpha.md",
      id: threeIds,
    })

    expect(view.result.current.comparison).toBeNull()
  })
})
