// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { useDocumentComparison } from "@/hooks/use-document-comparison"
import type { DocumentSession } from "@/types"

const session = (path: string, content = "x\n") =>
  ({ path, name: path.split("/").pop()!, content, version: "v1", dirty: false }) as DocumentSession

const three = [session("/w/alpha.md", "a\n"), session("/w/beta.md", "b\n"), session("/w/notes/beta.md", "c\n")]

describe("which two documents are being compared", () => {
  it("offers every open document except the one already in front", () => {
    const view = renderHook(() => useDocumentComparison(three, "/w/alpha.md"))

    expect(view.result.current.candidates.map((c) => c.path)).toEqual(["/w/beta.md", "/w/notes/beta.md"])
  })

  /** The same names the tab strip uses, so two documents called beta.md are told
      apart here the way they are told apart there - including the workspace
      root's own name, which is what the labeller reaches for when the shorter
      suffixes collide. */
  it("names them the way the tabs do", () => {
    const view = renderHook(() => useDocumentComparison(three, "/w/alpha.md"))

    expect(view.result.current.candidates.map((c) => c.label)).toEqual(["w/beta", "notes/beta"])
    expect(view.result.current.activeLabel).toBe("alpha")
  })

  it("compares nothing until it is asked to", () => {
    const view = renderHook(() => useDocumentComparison(three, "/w/alpha.md"))

    expect(view.result.current.comparison).toBeNull()
  })

  it("puts the active document on the left and the chosen one on the right", () => {
    const view = renderHook(() => useDocumentComparison(three, "/w/alpha.md"))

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
      ({ documents }: { documents: DocumentSession[] }) => useDocumentComparison(documents, "/w/alpha.md"),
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
      ({ activePath }: { activePath: string }) => useDocumentComparison(three, activePath),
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
      ({ activePath }: { activePath: string }) => useDocumentComparison(three, activePath),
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
        useDocumentComparison(documents, activePath),
      { initialProps: { documents: three, activePath: "/w/alpha.md" } },
    )
    act(() => view.result.current.compareWith("/w/beta.md"))

    view.rerender({ documents: [...three, created], activePath: "/w/brand-new.md" })

    expect(view.result.current.comparison).toBeNull()
  })
})
