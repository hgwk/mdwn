// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"

import { readZoom, stepZoom } from "@/lib/zoom"

describe("zoom", () => {
  afterEach(() => stepZoom(0))

  it("steps larger and smaller, stops at the ends, and resets", () => {
    stepZoom(1)
    expect(readZoom()).toBe(1.1)
    expect(document.documentElement.style.getPropertyValue("zoom")).toBe("1.1")
    for (let i = 0; i < 10; i += 1) stepZoom(-1)
    expect(readZoom()).toBe(0.8)
    stepZoom(0)
    expect(readZoom()).toBe(1)
    expect(document.documentElement.style.getPropertyValue("zoom")).toBe("")
  })
})
