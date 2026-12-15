// @vitest-environment jsdom
import { renderHook } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { useRecentDocuments } from "@/hooks/use-recent-documents"

describe("recently shown documents", () => {
  it("lists them newest first, without the one in front or repeats", () => {
    const view = renderHook(({ path }) => useRecentDocuments(path), { initialProps: { path: "/a" as string | null } })
    view.rerender({ path: "/b" })
    view.rerender({ path: "/a" })
    view.rerender({ path: "/c" })

    expect(view.result.current).toEqual(["/a", "/b"])
  })
})
