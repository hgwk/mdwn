// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { RecoveryAlert } from "./recovery-alert"

afterEach(cleanup)

const offer = { id: "a", label: "sub/note.md", folder: "w", savedAt: 0, total: 1, refusal: null as string | null, busy: false }
function show(change: Partial<typeof offer> = {}, notice: string | null = null, failure: string | null = null) {
  const recovered = {
    offer: { ...offer, ...change }, notice, dismissNotice: vi.fn(), compare: vi.fn(async () => {}),
    restore: vi.fn(async () => {}), discard: vi.fn(async () => {}), later: vi.fn(),
  }
  const props = { recovered, failure, onDismissFailure: vi.fn(), onDismissed: vi.fn() }
  return { ...render(<RecoveryAlert {...props} />), ...props }
}
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement

it("names the document, its folder and what can be done", () => {
  const { recovered } = show({ total: 3, refusal: "It did not open." })
  const strip = screen.getByRole("alert")
  for (const text of ["sub/note.md", "“w”", "2 more", "It did not open."]) expect(strip.textContent).toContain(text)
  fireEvent.click(button("Compare"))
  expect(recovered.compare).toHaveBeenCalledOnce()
})

it("gives the focus back to the document once an answer took the strip away", async () => {
  const { recovered, onDismissed } = show()
  fireEvent.click(button("Restore"))
  await waitFor(() => expect(onDismissed).toHaveBeenCalledOnce())
  expect(recovered.restore).toHaveBeenCalledOnce()
})

it("does not discard the next copy with the second half of a double click", () => {
  const { recovered } = show()
  fireEvent.click(button("Discard"), { detail: 1 })
  fireEvent.click(button("Discard"), { detail: 2 })
  expect(recovered.discard).toHaveBeenCalledOnce()
})

it("waits while an answer is being carried out", () => {
  show({ busy: true })
  for (const name of ["Compare", "Restore", "Discard", "Ask again next time"]) expect(button(name).disabled).toBe(true)
})

it("tells a damaged copy and a copy that could not be kept, each with its own dismissal", () => {
  const { recovered, onDismissFailure } = show({}, "One is damaged.", "No space.")
  expect(screen.getAllByRole("alert")).toHaveLength(3)
  fireEvent.click(button("Dismiss recovery notice"))
  fireEvent.click(button("Dismiss recovery copy failure"))
  expect(recovered.dismissNotice).toHaveBeenCalledOnce()
  expect(onDismissFailure).toHaveBeenCalledOnce()
})
