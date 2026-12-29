// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { OpenRecentDialog } from "@/components/open-recent-dialog"

function show(folders = ["/Users/me/notes", "/Users/me/work"]) {
  const onOpen = vi.fn(), onOpenOther = vi.fn(), onClear = vi.fn()
  render(<OpenRecentDialog open folders={folders} onOpenChange={() => {}} onOpen={onOpen} onOpenOther={onOpenOther} onClear={onClear} />)
  return { onOpen, onOpenOther, onClear, field: screen.getByRole("combobox"), options: () => screen.queryAllByRole("option").map((option) => option.textContent) }
}

describe("Open Recent", () => {
  afterEach(cleanup)

  it("lists each folder with where it is, then the others, clearing last", () => {
    expect(show().options()).toEqual(["notes/Users/me/notes", "work/Users/me/work", "Open another folder…", "Clear recent folders"])
  })

  it("opens the one chosen by typing", () => {
    const { field, onOpen } = show()
    fireEvent.change(field, { target: { value: "wor" } })
    fireEvent.keyDown(field, { key: "Enter" })
    expect(onOpen).toHaveBeenCalledWith("/Users/me/work")
  })

  it("leads to a folder not opened before", () => {
    const { onOpenOther, onOpen } = show()
    fireEvent.click(screen.getByRole("option", { name: "Open another folder…" }))
    expect(onOpenOther).toHaveBeenCalledOnce()
    expect(onOpen).not.toHaveBeenCalled()
  })

  it("clears from the end of the list", () => {
    const { field, onClear, onOpen } = show()
    fireEvent.keyDown(field, { key: "ArrowUp" })
    fireEvent.keyDown(field, { key: "Enter" })
    expect(onClear).toHaveBeenCalledOnce()
    expect(onOpen).not.toHaveBeenCalled()
  })

  /** "old" is in "Clear recent folders": typed for a folder that is not
      there, Enter must not empty the list. */
  it("never offers clearing for something typed", () => {
    const { field, options, onClear } = show()
    fireEvent.change(field, { target: { value: "old" } })
    fireEvent.keyDown(field, { key: "Enter" })
    expect(options()).toEqual([])
    expect(onClear).not.toHaveBeenCalled()
  })

  it("says there are none", () => {
    expect(show([]).options()).toEqual([])
    expect(screen.getByRole("status").textContent).toBe("No recent folders.")
  })
})
