// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { beforeEach, expect, it } from "vitest"

import { useSidebarWidth } from "@/hooks/use-sidebar-width"

beforeEach(() => localStorage.clear())

it.each([[760, 240], [1280, 256], [2560, 320]])("in a window %i wide is %i until the reader chooses", (window_, width) => {
  window.innerWidth = window_
  const { result } = renderHook(() => useSidebarWidth())
  expect(result.current.width).toBe(width)
  act(() => result.current.adjust(12))
  expect(localStorage.getItem("mdwn.sidebar-width")).toBe(String(width + 12))
  act(() => result.current.reset())
  expect(result.current.width).toBe(width)
  expect(localStorage.getItem("mdwn.sidebar-width")).toBeNull()
})
