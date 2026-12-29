import { cleanup } from "@testing-library/react"
import { vi } from "vitest"

import type { DocumentSession } from "@/types"

export const documents = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel"].map(
  (name) => ({
    name: `${name}.md`,
    path: `/w/${name}.md`,
    content: "",
    version: "v1",
    dirty: false,
  }),
) as DocumentSession[]

const originalScrollIntoView = Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView")

export function installScrollMock() {
  const scrollIntoView = vi.fn()
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value: scrollIntoView,
    writable: true,
  })
  return scrollIntoView
}

export function installAnimationFrameMock() {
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
    run(id: number) {
      const callback = callbacks.get(id)
      callbacks.delete(id)
      callback?.(0)
    },
  }
}

/** Takes the page back to how it was. */
export function putBack() {
  cleanup()
  vi.unstubAllGlobals()
  if (originalScrollIntoView) {
    Object.defineProperty(Element.prototype, "scrollIntoView", originalScrollIntoView)
  } else {
    delete (Element.prototype as { scrollIntoView?: Element["scrollIntoView"] }).scrollIntoView
  }
  vi.restoreAllMocks()
}
