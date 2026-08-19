// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

// A binding can fail before it ever returns a promise - the bridge not being
// ready throws straight away - which a .catch on the result cannot see.
const bindings = { TrashSupport: vi.fn(() => { throw new Error("the backend was not ready") }) }
vi.mock("../../wailsjs/go/main/App", () => bindings)

const { useTrashSupport } = await import("@/hooks/use-trash-support")

describe("checking whether the system has a Trash", () => {
  it("does not leave the check pending forever when it fails", async () => {
    const view = renderHook(() => useTrashSupport())

    await waitFor(() => expect(bindings.TrashSupport).toHaveBeenCalled())

    // "still being checked" is true for a moment and false afterwards. Left as
    // the final explanation it tells the reader to keep waiting for something
    // that is not coming.
    await waitFor(() => expect(view.result.current.reason).toMatch(/could not be determined/i))
    expect(view.result.current.supported).toBe(false)
  })

  it("reports what the backend says when the check succeeds", async () => {
    bindings.TrashSupport.mockImplementationOnce((() => Promise.resolve({
      supported: true, platform: "darwin", displayName: "Trash", recoverable: true, reason: "",
    })) as unknown as () => never)

    const view = renderHook(() => useTrashSupport())

    await waitFor(() => expect(view.result.current.supported).toBe(true))
  })
})
