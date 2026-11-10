// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, openedWorkspace, resetBindings, workspace } from "./use-workspace.test-support"

const { useWorkspace } = await import("@/hooks/use-workspace")

/** Every launch reopens the remembered folder, and that open cannot be stopped.
    Measured in the running app with the filesystem root remembered: the scan runs
    at 58 to 75 per cent of a core, both buttons on the screen are disabled while
    it does, and a reload starts it again - not one enabled control anywhere. The
    reader cannot pick a different folder, because opening one is queued behind
    the scan that will not end, and the remembered path can only be cleared from
    outside the app. So a folder that never finishes opening does not cost one
    slow session; it costs every session after it.
 *
 *  A folder that MDWN began opening and never finished is not opened again on its
 *  own. It is offered instead, and the reader is told why, so the screen they land
 *  on has a way out of it. */
describe("a remembered folder that did not finish opening last time", () => {
  beforeEach(resetBindings)

  const remember = (path: string) => localStorage.setItem("mdwn.recent-workspace", path)
  const marker = () => localStorage.getItem("mdwn.reopening")

  it("is not opened again on its own", async () => {
    remember("/w")
    localStorage.setItem("mdwn.reopening", "/w")

    const view = renderHook(() => useWorkspace())
    await act(async () => { await Promise.resolve() })

    expect(bindings.ReopenWorkspace).not.toHaveBeenCalled()
    expect(view.result.current.snapshot).toBeNull()
  })

  it("is offered, with the reason it was not opened", async () => {
    remember("/w")
    localStorage.setItem("mdwn.reopening", "/w")

    const view = renderHook(() => useWorkspace())

    await waitFor(() => expect(view.result.current.recentWorkspaceName).toBe("w"))
    expect(view.result.current.error).toMatch(/did not finish opening/i)
  })

  /** And only once: having declined to open it, the mark is gone, so choosing it
      again behaves like any other folder. */
  it("forgets the mark once it has declined", async () => {
    remember("/w")
    localStorage.setItem("mdwn.reopening", "/w")

    renderHook(() => useWorkspace())
    await act(async () => { await Promise.resolve() })

    expect(marker()).toBeNull()
  })

  it("opens a folder that finished last time, and leaves no mark behind", async () => {
    remember("/w")
    bindings.ReopenWorkspace.mockResolvedValue(workspace)

    const view = renderHook(() => useWorkspace())

    await waitFor(() => expect(view.result.current.snapshot?.path).toBe("/w"))
    expect(bindings.ReopenWorkspace).toHaveBeenCalledWith("/w")
    await waitFor(() => expect(marker()).toBeNull())
  })

  /** A folder that failed for an ordinary reason - a disconnected drive - is not
      the same as one that never finished. The next launch should try it again. */
  it("leaves no mark when the open failed rather than hung", async () => {
    remember("/w")
    bindings.ReopenWorkspace.mockRejectedValue(new Error('workspace folder is unavailable: "w"'))

    const view = renderHook(() => useWorkspace())

    await waitFor(() => expect(view.result.current.error).toMatch(/cannot be found/))
    await waitFor(() => expect(marker()).toBeNull())
  })

  it("marks the folder while it is being opened", async () => {
    remember("/w")
    let release!: (value: unknown) => void
    bindings.ReopenWorkspace.mockReturnValue(new Promise((resolve) => { release = resolve }))

    renderHook(() => useWorkspace())

    await waitFor(() => expect(marker()).toBe("/w"))
    await act(async () => { release(workspace); await Promise.resolve() })
  })

  /** The mark has to mean "a previous run left this", not "something wrote this".
      Read live, the effect running a second time - which React does in
      development, and a changed dependency does at any time - saw the mark this
      run had just written and refused the folder it was in the middle of opening.
      Measured in the running app: the message and the scan appeared together. */
  it("does not refuse the folder it has just started opening", async () => {
    remember("/w")
    let release!: (value: unknown) => void
    bindings.ReopenWorkspace.mockReturnValue(new Promise((resolve) => { release = resolve }))

    const view = renderHook(() => useWorkspace())
    await waitFor(() => expect(marker()).toBe("/w"))
    // The effect runs again, as it does under development double-invocation.
    view.rerender()
    await act(async () => { await Promise.resolve() })

    expect(view.result.current.error).toBeNull()
    await act(async () => { release(workspace); await Promise.resolve() })
    await waitFor(() => expect(view.result.current.snapshot?.path).toBe("/w"))
  })

  /** The offer this makes is a retry, and a retry can hang exactly as the
      automatic attempt did - it is the same folder and the same scan. Marked only
      on the automatic path, a hung retry left nothing behind, so the launch after
      it opened the folder again and hung again: the protection alternated instead
      of holding. */
  it("marks the folder while a retry is running too", async () => {
    remember("/w")
    localStorage.setItem("mdwn.reopening", "/w")
    let release!: (value: unknown) => void
    bindings.ReopenWorkspace.mockReturnValue(new Promise((resolve) => { release = resolve }))
    const view = renderHook(() => useWorkspace())
    await waitFor(() => expect(view.result.current.recentWorkspaceName).toBe("w"))
    expect(marker()).toBeNull()

    act(() => { void view.result.current.retryRecentWorkspace() })

    await waitFor(() => expect(marker()).toBe("/w"))
    await act(async () => { release(workspace); await Promise.resolve() })
  })

  it("clears the mark once a retry settles", async () => {
    remember("/w")
    localStorage.setItem("mdwn.reopening", "/w")
    bindings.ReopenWorkspace.mockResolvedValue(workspace)
    const view = renderHook(() => useWorkspace())
    await waitFor(() => expect(view.result.current.recentWorkspaceName).toBe("w"))

    await act(async () => { await view.result.current.retryRecentWorkspace() })

    expect(view.result.current.snapshot?.path).toBe("/w")
    await waitFor(() => expect(marker()).toBeNull())
  })

  it("clears the mark when a retry fails rather than hangs", async () => {
    remember("/w")
    localStorage.setItem("mdwn.reopening", "/w")
    bindings.ReopenWorkspace.mockRejectedValue(new Error('workspace folder is unavailable: "w"'))
    const view = renderHook(() => useWorkspace())
    await waitFor(() => expect(view.result.current.recentWorkspaceName).toBe("w"))

    await act(async () => { await view.result.current.retryRecentWorkspace() })

    await waitFor(() => expect(marker()).toBeNull())
  })
})
