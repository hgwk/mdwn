// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const ComparedFiles = vi.hoisted(() => vi.fn())
vi.mock("../../wailsjs/go/main/App", () => ({ ComparedFiles }))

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

  it("compares a document with its text before it changed outside, until it is left", () => {
    const view = renderHook(
      ({ active }: { active: string }) => useDocumentComparison(three, active, threeIds),
      { initialProps: { active: "/w/alpha.md" } },
    )

    act(() => view.result.current.compareWithBefore("was\n"))

    expect(view.result.current.comparison).toEqual({
      left: { label: "alpha, before it changed", content: "was\n", path: "/w/alpha.md", otherVersion: true },
      right: { label: "alpha", content: "a\n", path: "/w/alpha.md" },
    })
    view.rerender({ active: "/w/beta.md" })
    expect(view.result.current.comparison).toBeNull()
    view.rerender({ active: "/w/alpha.md" })
    expect(view.result.current.comparison).toBeNull()
  })

  it("takes the last comparison asked for", () => {
    const view = renderHook(() => useDocumentComparison(three, "/w/alpha.md", threeIds))
    act(() => view.result.current.compareWithBefore("was\n"))
    act(() => view.result.current.compareWith("/w/beta.md"))
    expect(view.result.current.comparison?.right.path).toBe("/w/beta.md")
    act(() => view.result.current.compareWithBefore("was\n"))
    expect(view.result.current.comparison?.right.path).toBe("/w/alpha.md")
  })

  it("puts the active document on the left and the chosen one on the right", () => {
    const view = renderHook(() => useDocumentComparison(three, "/w/alpha.md", threeIds))

    act(() => view.result.current.compareWith("/w/notes/beta.md"))

    expect(view.result.current.comparison).toEqual({
      left: { label: "alpha", content: "a\n", path: "/w/alpha.md" },
      right: { label: "notes/beta", content: "c\n", path: "/w/notes/beta.md" },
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
      left: { label: "alpha", content: "a\n", path: "/w/alpha.md" },
      right: { label: "renamed", content: "c\n", path: "/w/notes/renamed.md" },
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

  describe("two files named from outside", () => {
    const files = [{ path: "/w/alpha.md", content: "on disk\n" }, { path: "/x/alpha.md", content: "x\n" }] as const
    const start = (active: string | null, folder?: string) => {
      const view = renderHook((now: { active: string | null; folder?: string; returning: boolean }) =>
        useDocumentComparison(now.active ? three : [], now.active, threeIds, now.folder, now.returning),
      { initialProps: { active, folder, returning: false } })
      act(() => view.result.current.compareFiles(...files))
      return view
    }

    it("shows what is typed where one is open, and tells the names apart", () => {
      expect(start("/w/beta.md", "/w").result.current.comparison).toEqual({
        left: { label: "w/alpha", content: "a\n", path: "/w/alpha.md" }, right: { label: "x/alpha", content: "x\n", path: "/x/alpha.md" },
      })
    })

    describe("on disk", () => {
      beforeEach(() => { vi.useFakeTimers(); ComparedFiles.mockReset().mockResolvedValue([]) })
      afterEach(() => vi.useRealTimers())
      const aMoment = () => act(() => vi.advanceTimersByTimeAsync(2000))
      const texts = (view: ReturnType<typeof start>) =>
        [view.result.current.comparison?.left.content, view.result.current.comparison?.right.content]

      it("are followed, except where one is open, and one that is gone stays", async () => {
        const view = start("/w/beta.md", "/w")
        ComparedFiles.mockResolvedValue([{ path: "/w/alpha.md", content: "new on disk\n" }, { path: "/x/alpha.md", content: "x2\n" }])
        await aMoment()
        expect(texts(view)).toEqual(["a\n", "x2\n"])
        ComparedFiles.mockResolvedValue([{ path: "/x/alpha.md", content: "", gone: true }])
        await aMoment()
        expect(texts(view)).toEqual(["a\n", "x2\n"])
        expect(view.result.current.comparison?.right).toMatchObject({ gone: true, otherVersion: true })
        ComparedFiles.mockResolvedValue([])
        await aMoment()
        expect(view.result.current.comparison?.right.gone).toBe(true)
        ComparedFiles.mockRejectedValueOnce(new Error("no")).mockResolvedValue([{ path: "/x/alpha.md", content: "x3\n" }])
        await aMoment()
        await aMoment()
        expect(texts(view)).toEqual(["a\n", "x3\n"])
        expect(view.result.current.comparison?.right.gone).toBeUndefined()
      })

      it("are not read once the comparison is over, nor for two open documents", async () => {
        const view = start("/w/beta.md", "/w")
        act(() => view.result.current.stopComparing())
        act(() => view.result.current.compareWith("/w/alpha.md"))
        await aMoment()
        expect(ComparedFiles).not.toHaveBeenCalled()
      })

      it("an answer for the two before is not put on the two after", async () => {
        const view = start("/w/beta.md", "/w")
        let answer = (_: unknown) => {}
        ComparedFiles.mockReturnValueOnce(new Promise((resolve) => { answer = resolve }))
        await aMoment()
        act(() => view.result.current.compareFiles({ path: "/x/alpha.md", content: "later\n" }, { path: "/x/c.md", content: "c\n" }))
        await act(async () => answer([{ path: "/x/alpha.md", content: "earlier\n" }]))
        expect(texts(view)).toEqual(["later\n", "c\n"])
      })
    })

    it("ends when another document or folder is brought up", () => {
      const view = start("/w/beta.md", "/w")
      view.rerender({ active: "/w/alpha.md", folder: "/w", returning: false })
      expect(view.result.current.comparison).toBeNull()
      const other = start(null, "/w")
      other.rerender({ active: null, folder: "/x", returning: true })
      expect(other.result.current.comparison).toBeNull()
    })

    it("stays while the last folder and its tabs come back at launch", () => {
      const view = start(null)
      view.rerender({ active: null, folder: "/w", returning: true })
      view.rerender({ active: "/w/beta.md", folder: "/w", returning: true })
      view.rerender({ active: "/w/beta.md", folder: "/w", returning: false })
      expect(view.result.current.comparison).not.toBeNull()
      act(() => view.result.current.stopComparing())
      expect(view.result.current.comparison).toBeNull()
    })
  })
})
