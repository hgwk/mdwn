// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const { createPreview } = vi.hoisted(() => ({ createPreview: vi.fn() }))
vi.mock("@/editor/create-editor", () => ({ createMarkdownPreview: createPreview }))

import { MarkdownEditor } from "@/components/markdown-editor"

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (cause: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

/** Switching a 2.8MB document to the formatted view blocks the main thread for
    about seven seconds on a cold start - measured in the running app with a
    100ms ticker that lost 67 of its first 76 turns. Nothing can repaint during
    that, so whatever is on screen when the parse begins is what the reader stares
    at, and an empty pane reads exactly like the failure message this component
    already has. The effect runs after paint, so a word committed before it is
    the last thing painted. */
describe("the formatted preview while it is being built", () => {
  afterEach(() => { cleanup(); createPreview.mockReset() })

  it("says it is preparing until the preview is ready", async () => {
    const pending = deferred<{ source: string; update: () => void; destroy: () => Promise<void> }>()
    createPreview.mockReturnValue(pending.promise)

    const view = render(<MarkdownEditor content="# big" onChange={() => {}} mode="formatted" />)

    expect(screen.getByRole("status").textContent).toMatch(/preparing the formatted view/i)
    // The host has to be in the document already, or there is nothing to attach to.
    expect(view.container.querySelector(".milkdown-editor")).not.toBeNull()

    pending.resolve({ source: "# big", update: () => {}, destroy: async () => {} })

    await waitFor(() => expect(screen.queryByRole("status")).toBeNull())
    expect(view.container.querySelector(".milkdown-editor")).not.toBeNull()
  })

  it("still reports a preview that cannot be opened", async () => {
    const pending = deferred<never>()
    createPreview.mockReturnValue(pending.promise)
    render(<MarkdownEditor content="# big" onChange={() => {}} mode="formatted" />)

    pending.reject(new Error("no"))

    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/could not be opened/i))
  })

  /** Recording every painted frame with requestAnimationFrame showed the message
      was useless where it mattered: the loop recorded nothing between the click
      and t=14462ms, then "Preparing the formatted view" for one frame, then the
      preview 66ms later. React commits and runs the effect inside the same frame
      budget, so the compositor never produced a frame and the reader stared at
      the stale source view for fourteen seconds. The build has to wait for a
      paint first. */
  it("waits for a painted frame before it starts building", async () => {
    const pending = deferred<{ source: string; update: () => void; destroy: () => Promise<void> }>()
    createPreview.mockReturnValue(pending.promise)
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frames.push(callback)
      return frames.length
    })
    vi.stubGlobal("cancelAnimationFrame", () => {})

    render(<MarkdownEditor content="# big" onChange={() => {}} mode="formatted" />)

    expect(screen.getByRole("status").textContent).toMatch(/preparing the formatted view/i)
    expect(createPreview).not.toHaveBeenCalled()

    // Two frames: one to let the message paint, the next to start the work.
    while (frames.length > 0) frames.shift()!(0)
    expect(createPreview).toHaveBeenCalledOnce()

    pending.resolve({ source: "# big", update: () => {}, destroy: async () => {} })
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull())
    vi.unstubAllGlobals()
  })
})
