// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { TerminalPaneDialog } from "@/components/terminal-pane-dialog"

afterEach(cleanup)

const pane = (program: string, id: string, title: string, place: string) => ({ program, id, title, place })
const panes = [
  pane("rex", "block:aaaaaa", "claude", "work · aaaaaa"), pane("rex", "block:bbbbbb", "claude", "notes · bbbbbb"),
  ...Array.from({ length: 60 }, (_, index) => pane("tmux", `%${index}`, "zsh", `many:${index}.0`)),
]

it("lists every pane with where it is, and finds one by its session", () => {
  const onChoose = vi.fn()
  render(<TerminalPaneDialog open panes={panes} onOpenChange={() => {}} onChoose={onChoose} finalFocus={() => null} />)
  expect(screen.getAllByRole("option")).toHaveLength(62)
  const field = screen.getByRole("combobox")
  fireEvent.change(field, { target: { value: "notes" } })
  expect(screen.getAllByRole("option")[0].textContent).toBe("clauderex · notes · bbbbbb")
  fireEvent.keyDown(field, { key: "Enter" })
  expect(onChoose).toHaveBeenCalledWith(panes[1], "")
})

it("sends a note along, by Enter in it, and not while a syllable is being composed", () => {
  const onChoose = vi.fn()
  render(<TerminalPaneDialog open panes={panes} onOpenChange={() => {}} onChoose={onChoose} finalFocus={() => null} />)
  const note = screen.getByLabelText("Note to send with the reference")
  fireEvent.change(note, { target: { value: "줄여 줘" } })
  fireEvent.keyDown(note, { key: "Enter", keyCode: 229 })
  expect(onChoose).not.toHaveBeenCalled()
  fireEvent.keyDown(note, { key: "Enter" })
  expect(onChoose).toHaveBeenCalledWith(panes[0], "줄여 줘")
})
