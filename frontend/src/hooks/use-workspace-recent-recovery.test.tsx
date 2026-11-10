// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, resetBindings } from "@/hooks/use-workspace.test-support"
import { useWorkspace } from "@/hooks/use-workspace"

const remembered = "/Volumes/remembered"

function reopening(cause: string) {
  localStorage.setItem("mdwn.recent-workspace", remembered)
  bindings.ReopenWorkspace.mockRejectedValue(new Error(cause))
  return renderHook(() => useWorkspace())
}

beforeEach(resetBindings)

/**
 * What happens to the folder MDWN remembers when it cannot be reopened.
 *
 * Checked in the running app both ways: moved out of the way, the empty screen
 * kept "Retry <name>" beside "Open folder" and pressing it brought the whole
 * workspace back; replaced by a file of the same name, the offer was gone and
 * only "Open folder" remained. The difference is the whole value of remembering
 * - a folder on a volume that is not mounted yet must not be forgotten because
 * the reader happened to open MDWN first.
 */
describe("a remembered folder that will not open", () => {
  it("is kept, and offered again, when the failure could pass", async () => {
    const view = reopening('workspace folder is unavailable: "remembered"')

    await waitFor(() => expect(view.result.current.recentWorkspaceName).toBe("remembered"))
    expect(localStorage.getItem("mdwn.recent-workspace")).toBe(remembered)
  })

  /** A folder that is simply gone was asked about at every launch, in the
      backend's own words. It is offered for this session and not remembered
      past it; only a folder on a drive or share may come back on its own. */
  it("is offered once, not at every launch, when it was not on a drive", async () => {
    localStorage.setItem("mdwn.recent-workspace", "/Users/me/w")
    bindings.ReopenWorkspace.mockRejectedValue(new Error('workspace folder is unavailable: "w"'))
    const view = renderHook(() => useWorkspace())

    await waitFor(() => expect(view.result.current.recentWorkspaceName).toBe("w"))
    expect(view.result.current.error).toMatch(/moved or deleted/)
    expect(localStorage.getItem("mdwn.recent-workspace")).toBeNull()
  })

  /** The one failure that cannot pass: something is there, and it is not a
      folder. Reopening it would refuse for the same reason every time, so the
      offer would be a button that never works. */
  it("is forgotten when the path is there and is not a folder", async () => {
    const view = reopening('workspace folder is missing: "remembered" is not a folder')

    await waitFor(() => expect(localStorage.getItem("mdwn.recent-workspace")).toBeNull())
    expect(view.result.current.recentWorkspaceName).toBeNull()
  })

  it("says why either way", async () => {
    const view = reopening('workspace folder is unavailable: "remembered"')

    await waitFor(() => expect(view.result.current.error ?? view.result.current.actionError)
      .toMatch(/cannot be found/i))
  })

  /** The offer has to stay up across an attempt. It used to be withdrawn while the
      reopen ran and a new button put back on failure, so the reader's focus went
      with the old node - measured in the running app, pressing Retry on a folder
      that was still missing left the active element on <body>, with the offer
      blinking out and back for no reason. */
  it("keeps the offer up while the attempt runs", async () => {
    const view = reopening('workspace folder is unavailable: "remembered"')
    await waitFor(() => expect(view.result.current.recentWorkspaceName).toBe("remembered"))

    await act(async () => { await view.result.current.retryRecentWorkspace() })

    expect(view.result.current.recentWorkspaceName).toBe("remembered")
  })
})

/** Reopening the remembered folder at startup did not count as being busy, so
    the empty screen showed "Open folder" - the screen that means no folder is
    open - for as long as the scan took. Measured in the running app on a folder
    of 28,800 documents: that screen stood for over 76 seconds while the backend
    was working at full tilt, with nothing said and no way to stop it. Pressing
    "Open folder" during it started a second one.

    Picking a folder and pressing Retry were both already counted. This is the
    third way in and the one every launch uses. */
describe("reopening the remembered folder at startup", () => {
  it("counts as busy while it runs", async () => {
    localStorage.setItem("mdwn.recent-workspace", remembered)
    let settle = (value: unknown) => { void value }
    bindings.ReopenWorkspace.mockReturnValue(new Promise((resolve) => { settle = resolve }))

    const view = renderHook(() => useWorkspace())

    await waitFor(() => expect(view.result.current.busy).toBe(true))

    await act(async () => {
      settle({ path: remembered, identity: "id", entries: [], skippedLinks: 0 })
    })
    await waitFor(() => expect(view.result.current.busy).toBe(false))
  })

  it("stops counting when it fails", async () => {
    const view = reopening('workspace folder is unavailable: "remembered"')

    await waitFor(() => expect(view.result.current.recentWorkspaceName).toBe("remembered"))
    expect(view.result.current.busy).toBe(false)
  })
})
