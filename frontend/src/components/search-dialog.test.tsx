// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const search = vi.fn()
vi.mock("../../wailsjs/go/main/App", () => ({ SearchWorkspace: (query: string) => search(query) }))

const { SearchDialog } = await import("@/components/search-dialog")

const match = (relative: string, line: number, text: string) => ({ path: `/w/${relative}`, relative, name: relative, line, text })

function show(onChoose = vi.fn()) {
  render(<SearchDialog open onOpenChange={() => {}} onChoose={onChoose} />)
  return { onChoose, field: screen.getByRole("combobox", { name: "Search in files" }) }
}

describe("searching the workspace", () => {
  afterEach(() => {
    cleanup()
    search.mockReset()
  })

  it("lists each matching line and opens the chosen one at its line", async () => {
    search.mockResolvedValue({ matches: [match("a.md", 3, "the plan is set"), match("notes/b.md", 1, "plan b")], complete: true })
    const { onChoose, field } = show()

    fireEvent.change(field, { target: { value: "plan" } })
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2))
    expect(screen.getByText("notes/b.md · line 1")).toBeTruthy()
    fireEvent.keyDown(field, { key: "ArrowDown" })
    fireEvent.keyDown(field, { key: "Enter" })

    expect(search).toHaveBeenCalledWith("plan")
    expect(onChoose).toHaveBeenCalledWith("/w/notes/b.md", 1)
  })

  /** It holds the lock saves wait on, so it waits for typing to pause. */
  it("searches once for a burst of typing", async () => {
    search.mockResolvedValue({ matches: [], complete: true })
    const { field } = show()

    for (const value of ["p", "pl", "pla", "plan"]) fireEvent.change(field, { target: { value } })
    await waitFor(() => expect(search).toHaveBeenCalled())

    expect(search).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledWith("plan")
  })

  it("says when it stopped before searching everything", async () => {
    search.mockResolvedValue({ matches: [match("a.md", 1, "plan")], complete: false })
    const { field } = show()

    fireEvent.change(field, { target: { value: "plan" } })

    await waitFor(() => expect(screen.getByText("Showing the first 1 matches.")).toBeTruthy())
  })

  it("says nothing holds the words when nothing does", async () => {
    search.mockResolvedValue({ matches: [], complete: true })
    const { field } = show()

    fireEvent.change(field, { target: { value: "zzz" } })

    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("No document holds that."))
  })
})
