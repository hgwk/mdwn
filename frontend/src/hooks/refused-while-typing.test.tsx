// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { HeldTyping } from "@/components/held-typing"
import { deliverTyping } from "@/lib/held-typing"
import { bindings, deferred, resetBindings } from "./use-workspace.test-support"

const { useWorkspace } = await import("@/hooks/use-workspace")

beforeEach(() => { vi.useFakeTimers(); resetBindings() })
afterEach(() => { cleanup(); vi.useRealTimers() })

let workspace: ReturnType<typeof useWorkspace>
function Window() {
  workspace = useWorkspace()
  const { typingWaits, typingGoesTo } = workspace
  return typingWaits
    ? <HeldTyping path="gone" onTyped={(text) => deliverTyping(typingGoesTo(), text)} onStay={() => {}} />
    : null
}

it("lets the reader finish before it says a document could not be opened, and counts all they typed", async () => {
  render(<Window />)
  const slow = deferred<never>()
  bindings.ReadDocument.mockReturnValue(slow.promise)
  await act(async () => { void workspace.openDocument("/w/gone.md") })
  const field = document.activeElement as HTMLTextAreaElement
  expect(field.tagName).toBe("TEXTAREA")
  const type = (text: string) => {
    field.value += text
    field.dispatchEvent(new KeyboardEvent("keydown", { key: text, bubbles: true }))
  }
  const after = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  type("a")
  await act(async () => { slow.reject("permission denied") })
  await after(600)
  type("b")
  await after(900)
  expect([workspace.error, document.activeElement]).toEqual([null, field])
  await after(100)
  expect(workspace.error).toBe("permission denied. The 2 characters you typed for it will go into it when it opens, and a recovery copy is offered when MDWN next starts.")
})
