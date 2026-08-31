// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { createPreview } = vi.hoisted(() => ({ createPreview: vi.fn() }))
vi.mock("@/editor/create-editor", () => ({ createMarkdownPreview: createPreview }))

import { MAX_FORMATTED_PREVIEW_BYTES, MarkdownEditor } from "@/components/markdown-editor"

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (cause: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function preview(source = "# big") {
  return { source, update: vi.fn(), destroy: vi.fn(async () => {}) }
}

function installFrameQueue() {
  let nextID = 0
  const callbacks = new Map<number, FrameRequestCallback>()
  const request = vi.fn((callback: FrameRequestCallback) => {
    const id = ++nextID
    callbacks.set(id, callback)
    return id
  })
  const cancel = vi.fn((id: number) => callbacks.delete(id))
  vi.stubGlobal("requestAnimationFrame", request)
  vi.stubGlobal("cancelAnimationFrame", cancel)
  return {
    cancel,
    request,
    pendingIDs: () => [...callbacks.keys()],
    runNext() {
      const next = callbacks.entries().next()
      if (next.done) throw new Error("no animation frame is pending")
      const [id, callback] = next.value
      callbacks.delete(id)
      callback(id * 16)
      return id
    },
  }
}

afterEach(() => {
  cleanup()
  createPreview.mockReset()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** The status needs one real paint before the renderer gets the main thread. Large
    files never reach the renderer at all; source mode remains the lossless fallback. */
let frames: FrameRequestCallback[] = []

describe("the formatted preview while it is being built", () => {
  beforeEach(() => {
    frames = []
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.push(callback); return frames.length })
    vi.stubGlobal("cancelAnimationFrame", () => {})
  })
  it("exposes a busy status and hides the unfinished document from assistive technology", async () => {
    const frames = installFrameQueue()
    const pending = deferred<ReturnType<typeof preview>>()
    createPreview.mockReturnValue(pending.promise)
    const view = render(<MarkdownEditor documentSession={1} content="# big" onChange={() => {}} mode="formatted" />)
    const host = view.container.querySelector<HTMLElement>(".mdwn-preview-pane")!
    const wrapper = host.parentElement!

    expect(screen.getByRole("status").textContent).toMatch(/preparing the formatted view/i)
    expect(screen.getByRole("status").getAttribute("aria-live")).toBe("polite")
    expect(wrapper.getAttribute("aria-busy")).toBe("true")
    expect(host.getAttribute("aria-hidden")).toBe("true")
    expect(host.hasAttribute("inert")).toBe(true)

    act(() => { frames.runNext(); frames.runNext() })
    pending.resolve(preview())

    await waitFor(() => expect(screen.queryByRole("status")).toBeNull())
    expect(wrapper.hasAttribute("aria-busy")).toBe(false)
    expect(host.hasAttribute("aria-hidden")).toBe(false)
    expect(host.hasAttribute("inert")).toBe(false)
  })

  it("reports a preview failure without first creating an unhandled rejection", async () => {
    const frames = installFrameQueue()
    const pending = deferred<never>()
    createPreview.mockReturnValue(pending.promise)
    render(<MarkdownEditor documentSession={1} content="# big" onChange={() => {}} mode="formatted" />)
    act(() => { frames.runNext(); frames.runNext() })
    expect(createPreview).toHaveBeenCalledOnce()

    await act(async () => {
      pending.reject(new Error("no"))
      await Promise.resolve()
    })

    expect(screen.getByRole("status").textContent).toMatch(/could not be opened/i)
  })

  it("starts building on a distinct second frame", () => {
    const frames = installFrameQueue()
    createPreview.mockReturnValue(new Promise(() => {}))
    render(<MarkdownEditor documentSession={1} content="# big" onChange={() => {}} mode="formatted" />)

    expect(frames.pendingIDs()).toHaveLength(1)
    act(() => { frames.runNext() })
    expect(createPreview).not.toHaveBeenCalled()
    expect(frames.pendingIDs()).toHaveLength(1)

    act(() => { frames.runNext() })
    expect(createPreview).toHaveBeenCalledOnce()
  })

  it.each(["first", "second"] as const)("cancels the pending %s frame when unmounted", (frame) => {
    const frames = installFrameQueue()
    createPreview.mockReturnValue(new Promise(() => {}))
    const view = render(<MarkdownEditor documentSession={1} content="# big" onChange={() => {}} mode="formatted" />)
    if (frame === "second") act(() => { frames.runNext() })
    const pending = frames.pendingIDs()[0]

    view.unmount()

    expect(frames.cancel).toHaveBeenCalledWith(pending)
    expect(frames.pendingIDs()).not.toContain(pending)
    expect(createPreview).not.toHaveBeenCalled()
  })

  it("destroys a preview that finishes after unmount", async () => {
    const frames = installFrameQueue()
    const pending = deferred<ReturnType<typeof preview>>()
    const instance = preview()
    createPreview.mockReturnValue(pending.promise)
    const view = render(<MarkdownEditor documentSession={1} content="# big" onChange={() => {}} mode="formatted" />)
    act(() => { frames.runNext(); frames.runNext() })
    view.unmount()

    pending.resolve(instance)

    await waitFor(() => expect(instance.destroy).toHaveBeenCalledOnce())
    expect(instance.update).not.toHaveBeenCalled()
  })

  it("starts with the latest content instead of parsing a superseded document twice", async () => {
    const frames = installFrameQueue()
    const pending = deferred<ReturnType<typeof preview>>()
    const instance = preview("latest value")
    createPreview.mockReturnValue(pending.promise)
    const view = render(<MarkdownEditor documentSession={1} content="stale value" onChange={() => {}} mode="formatted" />)
    view.rerender(<MarkdownEditor documentSession={1} content="latest value" onChange={() => {}} mode="formatted" />)

    act(() => { frames.runNext(); frames.runNext() })
    // The third argument is how the renderer reports a draw it could not
    // finish; what this test is about is the second one being the latest
    // content rather than the superseded one.
    expect(createPreview).toHaveBeenCalledWith(
      expect.any(HTMLElement), "latest value", expect.any(Function),
    )
    pending.resolve(instance)

    await waitFor(() => expect(screen.queryByRole("status")).toBeNull())
    expect(instance.update).not.toHaveBeenCalled()
  })

  it("destroys and detaches an instance whose catch-up update fails", async () => {
    const frames = installFrameQueue()
    const pending = deferred<ReturnType<typeof preview>>()
    const instance = preview("first")
    instance.update.mockImplementation(() => { throw new Error("cannot update") })
    createPreview.mockReturnValue(pending.promise)
    const view = render(<MarkdownEditor documentSession={1} content="first" onChange={() => {}} mode="formatted" />)
    act(() => { frames.runNext(); frames.runNext() })
    view.rerender(<MarkdownEditor documentSession={1} content="newest" onChange={() => {}} mode="formatted" />)

    pending.resolve(instance)

    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/could not be opened/i))
    expect(instance.update).toHaveBeenCalledOnce()
    expect(instance.destroy).toHaveBeenCalledOnce()
    view.rerender(<MarkdownEditor documentSession={1} content="later" onChange={() => {}} mode="formatted" />)
    expect(instance.update).toHaveBeenCalledOnce()
  })

  it.each([
    ["ASCII", "x".repeat(MAX_FORMATTED_PREVIEW_BYTES + 1)],
    ["multibyte", "한".repeat(Math.floor(MAX_FORMATTED_PREVIEW_BYTES / 3) + 1)],
  ])("keeps an oversized %s document away from the renderer", (_label, content) => {
    const frames = installFrameQueue()
    const view = render(<MarkdownEditor documentSession={1} content={content} onChange={() => {}} mode="formatted" />)

    expect(screen.getByRole("status").textContent).toMatch(/too large.*source view/i)
    expect(view.container.querySelector(".mdwn-preview-pane")).toBeNull()
    expect(createPreview).not.toHaveBeenCalled()
    expect(frames.request).not.toHaveBeenCalled()
  })

  /** Measured in the running app on a 400 paragraph note: the preview holds
      11700px of content in a 707px pane, has no focusable element inside it, and
      its scroller is not focusable either - so a reader without a pointer sees
      the first screen and nothing else. And switching to it dropped focus on
      <body>, because the source editor held it and simply unmounted. */
  it("gives the preview a focusable, named scroller", async () => {
    const pending = deferred<{ source: string; update: () => void; destroy: () => Promise<void> }>()
    createPreview.mockReturnValue(pending.promise)
    const view = render(<MarkdownEditor documentSession={1} content="# big" onChange={() => {}} mode="formatted" />)
    while (frames.length > 0) frames.shift()!(0)
    pending.resolve({ source: "# big", update: () => {}, destroy: async () => {} })
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull())

    const scroller = view.container.querySelector(".mdwn-preview-pane") as HTMLElement
    expect(scroller.tabIndex).toBe(0)
    expect(scroller.getAttribute("aria-label")).toBeTruthy()
  })

  it("takes focus when the preview is ready and nothing else holds it", async () => {
    const pending = deferred<{ source: string; update: () => void; destroy: () => Promise<void> }>()
    createPreview.mockReturnValue(pending.promise)
    const view = render(<MarkdownEditor documentSession={1} content="# big" onChange={() => {}} mode="formatted" />)
    while (frames.length > 0) frames.shift()!(0)
    pending.resolve({ source: "# big", update: () => {}, destroy: async () => {} })

    await waitFor(() => expect(document.activeElement).toBe(view.container.querySelector(".mdwn-preview-pane")))
  })

  it("leaves focus alone when something else already has it", async () => {
    const elsewhere = document.createElement("button")
    document.body.appendChild(elsewhere)
    elsewhere.focus()
    const pending = deferred<{ source: string; update: () => void; destroy: () => Promise<void> }>()
    createPreview.mockReturnValue(pending.promise)
    render(<MarkdownEditor documentSession={1} content="# big" onChange={() => {}} mode="formatted" />)
    while (frames.length > 0) frames.shift()!(0)
    pending.resolve({ source: "# big", update: () => {}, destroy: async () => {} })
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull())

    expect(document.activeElement).toBe(elsewhere)
    elsewhere.remove()
  })
})
