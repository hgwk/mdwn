// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const search = vi.fn()
vi.mock("../../wailsjs/go/main/App", () => ({ SearchWorkspace: (query: string, options: object) => search(query, options) }))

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

    expect(search).toHaveBeenCalledWith("plan", { matchCase: false, wholeWord: false })
    expect(onChoose).toHaveBeenCalledWith("/w/notes/b.md", 1)
  })

  /** It reads every document, so it waits for typing to pause. */
  it("searches once for a burst of typing", async () => {
    search.mockResolvedValue({ matches: [], complete: true })
    const { field } = show()

    for (const value of ["p", "pl", "pla", "plan"]) fireEvent.change(field, { target: { value } })
    await waitFor(() => expect(search).toHaveBeenCalled())

    expect(search).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledWith("plan", { matchCase: false, wholeWord: false })
  })

  it("says when it stopped before searching everything", async () => {
    search.mockResolvedValue({ matches: [match("a.md", 1, "plan")], complete: false })
    const { field } = show()

    fireEvent.change(field, { target: { value: "plan" } })

    await waitFor(() => expect(screen.getByText("Showing the first 1 matches.")).toBeTruthy())
  })

  it("says how many documents were passed over for not being downloaded", async () => {
    search.mockResolvedValue({ matches: [match("a.md", 1, "plan")], complete: true, notDownloaded: 3 })
    const { field } = show()
    fireEvent.change(field, { target: { value: "plan" } })
    await waitFor(() => expect(screen.getByText("3 documents not downloaded were not searched.")).toBeTruthy())

    search.mockResolvedValue({ matches: [match("a.md", 1, "plan b")], complete: false, notDownloaded: 1 })
    fireEvent.change(field, { target: { value: "plan b" } })
    await waitFor(() => expect(
      screen.getByText("Showing the first 1 matches. 1 document not downloaded was not searched."),
    ).toBeTruthy())

    search.mockResolvedValue({ matches: [], complete: true, notDownloaded: 3 })
    fireEvent.change(field, { target: { value: "absent" } })
    await waitFor(() => expect(
      screen.getByText("No document searched holds that. 3 documents not downloaded were not searched."),
    ).toBeTruthy())
  })

  it("says nothing holds the words when nothing does", async () => {
    search.mockResolvedValue({ matches: [], complete: true })
    const { field } = show()

    fireEvent.change(field, { target: { value: "zzz" } })

    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("No document holds that."))
  })

  /** It said no document held the words, having read only some of them. */
  it("does not say nothing holds the words when it stopped before searching everything", async () => {
    search.mockResolvedValue({ matches: [], complete: false })
    const { field } = show()

    fireEvent.change(field, { target: { value: "zzz" } })

    await waitFor(() => expect(screen.getByRole("status").textContent)
      .toBe("Not every document was searched. None so far holds that."))
    expect(screen.queryByText(/Showing the first/)).toBeNull()
  })

  it("marks the words found in each line, whatever their case", async () => {
    search.mockResolvedValue({ matches: [match("a.md", 1, "The PLAN (v1) is a plan (v1)")], complete: true })
    const { field } = show()

    fireEvent.change(field, { target: { value: " plan (v1) " } })
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1))

    const option = screen.getByRole("option")
    expect([...option.querySelectorAll("mark")].map((mark) => mark.textContent)).toEqual(["PLAN (v1)", "plan (v1)"])
    expect(option.textContent).toContain("The PLAN (v1) is a plan (v1)")
  })

  it("says a search failed rather than that nothing was found", async () => {
    search.mockRejectedValue("The workspace folder is no longer there.")
    const { field } = show()

    fireEvent.change(field, { target: { value: "plan" } })

    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("The workspace folder is no longer there."))
  })

  /** Going through results means opening one, then coming back for the next. */
  it("opens again on the last search, selected so typing replaces it", async () => {
    search.mockResolvedValue({ matches: [match("a.md", 3, "the plan"), match("b.md", 1, "plan b")], complete: true })
    const dialog = (open: boolean) => <SearchDialog open={open} onOpenChange={() => {}} onChoose={() => {}} />
    const { rerender } = render(dialog(true))
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "plan" } })
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2))

    rerender(dialog(false))
    await waitFor(() => expect(screen.queryByRole("combobox")).toBeNull())
    rerender(dialog(true))

    const field = await screen.findByRole<HTMLInputElement>("combobox")
    expect(field.value).toBe("plan")
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2))
    await waitFor(() => expect([field.selectionStart, field.selectionEnd]).toEqual([0, 4]))
  })

  /** The list still shows the search before while the next one runs. Enter
      pressed then opened a document that does not hold the words typed. */
  describe("before the search for what is typed has answered", () => {
    const planThenBudget = async (onChoose: Parameters<typeof show>[0]) => {
      search.mockResolvedValueOnce({ matches: [match("plan.md", 3, "the plan"), match("other.md", 5, "a plan")], complete: true })
      let answer: (value: unknown) => void = () => {}
      search.mockReturnValueOnce(new Promise((resolve) => { answer = resolve }))
      const { field } = show(onChoose)
      fireEvent.change(field, { target: { value: "plan" } })
      await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2))
      fireEvent.change(field, { target: { value: "budget" } })
      return { field, answer: async (matches: unknown[]) => {
        await waitFor(() => expect(search).toHaveBeenCalledTimes(2))
        await act(async () => answer({ matches, complete: true }))
      } }
    }

    it("Enter opens the first result for the words typed, once it is found", async () => {
      const onChoose = vi.fn()
      const { field, answer } = await planThenBudget(onChoose)

      fireEvent.keyDown(field, { key: "Enter" })
      expect(onChoose).not.toHaveBeenCalled()
      await answer([match("budget.md", 9, "the budget")])

      expect(onChoose.mock.calls).toEqual([["/w/budget.md", 9]])
    })

    it("Enter opens nothing when nothing holds the words", async () => {
      const onChoose = vi.fn()
      const { field, answer } = await planThenBudget(onChoose)

      fireEvent.keyDown(field, { key: "Enter" })
      await answer([])

      expect(onChoose).not.toHaveBeenCalled()
    })

    it("typing on takes the Enter back", async () => {
      const onChoose = vi.fn()
      const { field } = await planThenBudget(onChoose)
      search.mockReset()
      search.mockResolvedValue({ matches: [match("budgets.md", 1, "budgets")], complete: true })

      fireEvent.keyDown(field, { key: "Enter" })
      fireEvent.change(field, { target: { value: "budgets" } })
      await waitFor(() => expect(screen.getByText("budgets.md · line 1")).toBeTruthy())

      expect(onChoose).not.toHaveBeenCalled()
    })

    it("the arrows do not choose from the results before", async () => {
      const onChoose = vi.fn()
      const { field, answer } = await planThenBudget(onChoose)

      fireEvent.keyDown(field, { key: "ArrowDown" })
      await answer([match("budget.md", 9, "the budget"), match("later.md", 1, "budget")])
      fireEvent.keyDown(field, { key: "Enter" })

      expect(onChoose.mock.calls).toEqual([["/w/budget.md", 9]])
    })
  })
})
