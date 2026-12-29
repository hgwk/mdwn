// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const search = vi.fn()
vi.mock("../../wailsjs/go/main/App", () => ({ SearchWorkspace: (query: string, options: object) => search(query, options) }))
vi.mock("@/lib/platform", async (original) => ({ ...await original<object>(), isMac: true }))

const { SearchDialog } = await import("@/components/search-dialog")

const found = (text: string) => ({ matches: [{ path: "/w/a.md", relative: "a.md", name: "a.md", line: 1, text }], complete: true })
const dialog = (open: boolean, selected = "") =>
  <SearchDialog open={open} onOpenChange={() => {}} onChoose={() => {}} selectedWords={() => selected} />
const field = () => screen.getByRole<HTMLInputElement>("combobox")
const marks = () => [...document.querySelectorAll("mark")].map((mark) => mark.textContent)
const type = (value: string) => fireEvent.change(field(), { target: { value } })

beforeEach(() => { search.mockReset(); search.mockResolvedValue(found("Plan plan planning")) })
afterEach(cleanup)

describe("the search options", () => {
  it.each([
    ["Match Case", "KeyC", "ç", { matchCase: true, wholeWord: false }, ["plan", "plan"]],
    ["Match Whole Word", "KeyW", "∑", { matchCase: false, wholeWord: true }, ["Plan", "plan"]],
  ])("%s is turned on and off by its key, and searches again", async (label, code, key, options, marked) => {
    render(dialog(true))
    type("plan")
    await waitFor(() => expect(marks()).toEqual(["Plan", "plan", "plan"]))
    const toggle = screen.getByRole("button", { name: label })
    expect(toggle.getAttribute("aria-pressed")).toBe("false")

    fireEvent.keyDown(field(), { key, code, altKey: true, metaKey: true })
    expect(toggle.getAttribute("aria-pressed")).toBe("true")
    await waitFor(() => expect(search).toHaveBeenLastCalledWith("plan", options))
    await waitFor(() => expect(marks()).toEqual(marked))

    fireEvent.keyDown(field(), { key, code, altKey: true, metaKey: true })
    await waitFor(() => expect(search).toHaveBeenLastCalledWith("plan", { matchCase: false, wholeWord: false }))
  })

  it("is turned on by a click, and stays on when the dialog opens again", async () => {
    const { rerender } = render(dialog(true))
    fireEvent.click(screen.getByRole("button", { name: "Match Case" }))
    rerender(dialog(false))
    await waitFor(() => expect(screen.queryByRole("combobox")).toBeNull())
    rerender(dialog(true))
    expect(screen.getByRole("button", { name: "Match Case" }).getAttribute("aria-pressed")).toBe("true")
  })

  it("leaves the letters alone without the whole chord", () => {
    render(dialog(true))
    fireEvent.keyDown(field(), { key: "c", code: "KeyC", metaKey: true })
    fireEvent.keyDown(field(), { key: "ç", code: "KeyC", altKey: true })
    expect(screen.getByRole("button", { name: "Match Case" }).getAttribute("aria-pressed")).toBe("false")
  })

  it("marks a Hangul word only where it stands alone", async () => {
    search.mockResolvedValue(found("회의록 회의 회의를"))
    render(dialog(true))
    fireEvent.click(screen.getByRole("button", { name: "Match Whole Word" }))
    type("회의")
    await waitFor(() => expect(marks()).toEqual(["회의"]))
    expect(document.querySelector("mark")!.previousSibling!.textContent).toBe("회의록 ")
  })
})

describe("words selected in the document", () => {
  it("are looked for on opening, and otherwise the last search is", async () => {
    const { rerender } = render(dialog(true))
    type("last")
    rerender(dialog(false))
    await waitFor(() => expect(screen.queryByRole("combobox")).toBeNull())

    rerender(dialog(true, "chosen words"))
    expect(field().value).toBe("chosen words")
    await waitFor(() => expect(search).toHaveBeenLastCalledWith("chosen words", expect.anything()))
    rerender(dialog(false))
    await waitFor(() => expect(screen.queryByRole("combobox")).toBeNull())

    rerender(dialog(true))
    expect(field().value).toBe("chosen words")
  })
})
