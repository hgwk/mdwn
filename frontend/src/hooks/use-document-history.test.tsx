// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { useDocumentHistory } from "@/hooks/use-document-history"

describe("back and forward through documents", () => {
  it("goes back to where a link was followed from, and forward again", () => {
    const show = vi.fn()
    const view = renderHook(({ path }) => useDocumentHistory(path, show, "/w", () => true), { initialProps: { path: "/a" as string | null } })
    view.rerender({ path: "/b" })
    view.rerender({ path: "/c" })

    act(() => view.result.current.back())
    expect(show).toHaveBeenLastCalledWith("/b")
    view.rerender({ path: "/b" })
    act(() => view.result.current.back())
    expect(show).toHaveBeenLastCalledWith("/a")
    view.rerender({ path: "/a" })
    act(() => view.result.current.forward())
    expect(show).toHaveBeenLastCalledWith("/b")
  })

  it("drops what was ahead when a document is shown another way", () => {
    const show = vi.fn()
    const view = renderHook(({ path }) => useDocumentHistory(path, show, "/w", () => true), { initialProps: { path: "/a" as string | null } })
    view.rerender({ path: "/b" })
    act(() => view.result.current.back())
    view.rerender({ path: "/a" })
    view.rerender({ path: "/d" })
    show.mockClear()

    act(() => view.result.current.forward())
    expect(show).not.toHaveBeenCalled()
  })
})

describe("a trail with documents that are gone", () => {
  it("passes over a document no longer in the workspace", () => {
    const show = vi.fn()
    const gone = new Set(["/b"])
    const view = renderHook(({ path }) => useDocumentHistory(path, show, "/w", (p) => !gone.has(p)), { initialProps: { path: "/a" as string | null } })
    view.rerender({ path: "/b" })
    view.rerender({ path: "/c" })

    act(() => view.result.current.back())
    expect(show).toHaveBeenLastCalledWith("/a")
  })

  it("lands two quick steps back without losing the way forward", () => {
    const show = vi.fn()
    const view = renderHook(({ path }) => useDocumentHistory(path, show, "/w", () => true), { initialProps: { path: "/a" as string | null } })
    view.rerender({ path: "/b" })
    view.rerender({ path: "/c" })

    act(() => { view.result.current.back(); view.result.current.back() })
    view.rerender({ path: "/b" })
    view.rerender({ path: "/a" })
    act(() => view.result.current.forward())

    expect(show).toHaveBeenLastCalledWith("/b")
  })
})

describe("whether there is anywhere to go", () => {
  it("follows the trail, passing over documents that are gone", () => {
    let gone = new Set<string>()
    const view = renderHook(({ path }) => useDocumentHistory(path, () => {}, "/w", (p) => !gone.has(p)), { initialProps: { path: "/a" as string | null } })
    const ways = () => [view.result.current.canGoBack, view.result.current.canGoForward]
    expect(ways()).toEqual([false, false])
    view.rerender({ path: "/b" })
    expect(ways()).toEqual([true, false])
    act(() => view.result.current.back())
    view.rerender({ path: "/a" })
    expect(ways()).toEqual([false, true])
    gone = new Set(["/b"])
    view.rerender({ path: "/a" })
    expect(ways()).toEqual([false, false])
  })
})
