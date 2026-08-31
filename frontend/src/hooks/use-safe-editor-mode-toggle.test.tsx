// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { useSafeEditorModeToggle } from "@/hooks/use-safe-editor-mode-toggle"

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

describe("safe editor mode toggle", () => {
  it("settles a dirty source before entering formatted mode", async () => {
    const saving = deferred<boolean>()
    const saveDocument = vi.fn(() => saving.promise)
    const toggle = vi.fn()
    const view = renderHook(() => useSafeEditorModeToggle({
      mode: "source", activePath: "/w/note.md", dirty: true, saveDocument, toggle,
    }))

    let request!: Promise<void>
    act(() => { request = view.result.current() })
    expect(saveDocument).toHaveBeenCalledWith("/w/note.md")
    expect(toggle).not.toHaveBeenCalled()
    await act(async () => { saving.resolve(true); await request })
    expect(toggle).toHaveBeenCalledOnce()
  })

  it("stays in source mode when the edit cannot be saved", async () => {
    const toggle = vi.fn()
    const view = renderHook(() => useSafeEditorModeToggle({
      mode: "source", activePath: "/w/note.md", dirty: true,
      saveDocument: async () => false, toggle,
    }))
    await act(async () => { await view.result.current() })
    expect(toggle).not.toHaveBeenCalled()
  })

  it("does not switch a different document after a pending save", async () => {
    const saving = deferred<boolean>()
    const toggle = vi.fn()
    const view = renderHook(
      ({ path }) => useSafeEditorModeToggle({
        mode: "source", activePath: path, dirty: true,
        saveDocument: () => saving.promise, toggle,
      }),
      { initialProps: { path: "/w/one.md" } },
    )
    let request!: Promise<void>
    act(() => { request = view.result.current() })
    view.rerender({ path: "/w/two.md" })
    await act(async () => { saving.resolve(true); await request })
    expect(toggle).not.toHaveBeenCalled()
  })

  it("runs only one save while a toggle is pending", async () => {
    const saving = deferred<boolean>()
    const saveDocument = vi.fn(() => saving.promise)
    const toggle = vi.fn()
    const view = renderHook(() => useSafeEditorModeToggle({
      mode: "source", activePath: "/w/note.md", dirty: true, saveDocument, toggle,
    }))
    let first!: Promise<void>
    act(() => { first = view.result.current(); void view.result.current() })
    expect(saveDocument).toHaveBeenCalledOnce()
    await act(async () => { saving.resolve(true); await first })
    expect(toggle).toHaveBeenCalledOnce()
  })

  /** Refusing is right - the edit is only in memory, and entering formatted mode
      hands the main thread to the renderer - but it refused without a word.
      Measured in the running app at 760x520 on a document in a folder the account
      cannot write: the save-failure banner was on screen, the view toggle was
      enabled and reported aria-pressed="false", and pressing it did nothing at
      all, twice. The footer's own neighbouring control carries the rule this
      broke: "hidden rather than disabled when there is nothing to compare with,
      so it never invites a press that refuses".

      Said rather than forbidden. The press retries the save, so a reader who has
      since fixed the folder gets their view; disabling the control would take
      that away. And what the banner cannot say is why the view did not change. */
  it("says why it stayed in source mode when the edit cannot be saved", async () => {
    const refused: string[] = []
    const view = renderHook(() => useSafeEditorModeToggle({
      mode: "source", activePath: "/w/note.md", dirty: true,
      saveDocument: async () => false, toggle: () => {},
      onRefused: (message) => refused.push(message),
    }))

    await act(async () => { await view.result.current() })

    expect(refused).toEqual(["“note.md” stayed in the Markdown source view: the edit could not be saved."])
  })

  it("says nothing when the save settles and the view changes", async () => {
    const refused: string[] = []
    const toggle = vi.fn()
    const view = renderHook(() => useSafeEditorModeToggle({
      mode: "source", activePath: "/w/note.md", dirty: true,
      saveDocument: async () => true, toggle,
      onRefused: (message) => refused.push(message),
    }))

    await act(async () => { await view.result.current() })

    expect(toggle).toHaveBeenCalledOnce()
    expect(refused).toEqual([])
  })

  /** Leaving formatted mode saves nothing and cannot refuse, and a clean source
      needs no save either. Neither is a refusal to report. */
  it.each([
    ["formatted", true],
    ["source", false],
  ])("says nothing switching from %s mode with dirty=%s", async (mode, dirty) => {
    const refused: string[] = []
    const view = renderHook(() => useSafeEditorModeToggle({
      mode: mode as "source" | "formatted", activePath: "/w/note.md", dirty,
      saveDocument: async () => false, toggle: () => {},
      onRefused: (message) => refused.push(message),
    }))

    await act(async () => { await view.result.current() })

    expect(refused).toEqual([])
  })

  /** The reader moved to another document while the save ran. Not switching is
      right and is not a refusal - nothing was denied them. */
  it("says nothing when the reader has moved on during the save", async () => {
    const refused: string[] = []
    const options = {
      mode: "source" as const, activePath: "/w/note.md", dirty: true,
      saveDocument: async () => true, toggle: vi.fn(),
      onRefused: (message: string) => refused.push(message),
    }
    const view = renderHook((props: typeof options) => useSafeEditorModeToggle(props), {
      initialProps: options,
    })

    let request!: Promise<void>
    act(() => { request = view.result.current() })
    view.rerender({ ...options, activePath: "/w/other.md" })
    await act(async () => { await request })

    expect(options.toggle).not.toHaveBeenCalled()
    expect(refused).toEqual([])
  })

  /** A name is written by whoever wrote the document and can run to 255 bytes,
      which is what the filesystem allows. The strip this lands in was made
      unbounded once before by a name that was really a path - 531 characters over
      five lines, pushing the editor down 97px - and the refused-link message
      beside this one already bounds its subject. */
  it("keeps a very long name from taking the strip over with it", async () => {
    const refused: string[] = []
    const long = "quarterly-planning-notes-".repeat(9) + ".md"
    const view = renderHook(() => useSafeEditorModeToggle({
      mode: "source", activePath: `/w/${long}`, dirty: true,
      saveDocument: async () => false, toggle: () => {},
      onRefused: (message) => refused.push(message),
    }))

    await act(async () => { await view.result.current() })

    expect(refused).toHaveLength(1)
    expect(refused[0].length).toBeLessThan(120)
    expect(refused[0]).toContain("\u2026\u201D")
  })
})
