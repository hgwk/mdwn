import { describe, expect, it } from "vitest"

import { neighbourTab } from "@/lib/tab-cycle"

const tabs = [{ path: "/a" }, { path: "/b" }, { path: "/c" }]

describe("the next and previous tab", () => {
  it("steps through the open documents, wrapping at the ends", () => {
    expect(neighbourTab(tabs, "/b", 1)).toBe("/c")
    expect(neighbourTab(tabs, "/c", 1)).toBe("/a")
    expect(neighbourTab(tabs, "/a", -1)).toBe("/c")
  })

  it("has nowhere to go with nothing open", () => {
    expect(neighbourTab([], null, 1)).toBeNull()
  })
})
