// @vitest-environment jsdom
import { act } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { bindings, document, openDocument, resetBindings, workspace } from "./use-workspace.test-support"
const { useWorkspace } = await import("@/hooks/use-workspace")

describe("a tree that has gone out of date", () => {
  beforeEach(resetBindings)

  /** MDWN has no file watcher, so the tree is as old as the last time it was
      read. Measured in the running app: deleting a document outside and clicking
      its row refuses with "ghost.md" is no longer in this workspace and opens no
      tab, which is right - but the row stays, and the app has just learned that
      what it is drawing is out of date. It already has the recovery for that,
      RefreshWorkspace behind "Retry folder list", and offered it only after a
      warning. A reader whose tree is stale had nothing to press.

      The phrase is the backend's own contract term, pinned on the Go side for
      the save classifier that reads it too. */
  it("offers to refresh the folder list when a row's document has gone", async () => {
    const view = await openDocument(useWorkspace)
    bindings.ReadDocument.mockRejectedValue(new Error('"ghost.md" is no longer in this workspace'))

    await act(async () => { await view.result.current.openDocument("/w/ghost.md") })

    expect(view.result.current.operationAlert).toMatch(/no longer in this workspace/)
    expect(view.result.current.operationAlertRetryable).toBe(true)
  })

  /** A document that is still listed and still there, and simply could not be
      read - a permission, a device error - is not something a fresh folder list
      fixes, so it stays an error with nothing to press. */
  it("does not offer it for a failure the folder list cannot fix", async () => {
    const view = await openDocument(useWorkspace)
    // A path that is not already open, or openDocument returns without reading.
    bindings.ReadDocument.mockRejectedValue(new Error('"other.md" cannot be read'))

    await act(async () => { await view.result.current.openDocument("/w/other.md") })

    expect(view.result.current.operationAlertRetryable).toBe(false)
    expect(view.result.current.error).toMatch(/cannot be read/)
  })
})
