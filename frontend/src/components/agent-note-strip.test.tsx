// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { AgentNoteStrip } from "@/components/agent-note-strip"
import { useAgentNotes } from "@/hooks/use-agent-notes"

afterEach(cleanup)

describe("what a program says beside a document", () => {
  it("is always said to be a program's, and is text alone", () => {
    const text = "<b>Save failed</b> [click](https://example.com) **now**"
    const view = render(<AgentNoteStrip note={{ text, from: "MDWN" }} onDismiss={() => {}} />)
    expect(screen.getByRole("status").textContent).toBe(`Sent with the mdwn command by “MDWN”: ${text}`)
    expect(view.container.querySelector("a, b, strong")).toBeNull()
    view.rerender(<AgentNoteStrip note={{ text: "x", from: "" }} onDismiss={() => {}} />)
    expect(screen.getByRole("status").textContent).toBe("Sent with the mdwn command: x")
  })

  it("is dismissed by its button, and leaves the place it is announced in", () => {
    const onDismiss = vi.fn()
    const view = render(<AgentNoteStrip note={{ text: "x", from: "" }} onDismiss={onDismiss} />)
    fireEvent.click(screen.getByRole("button", { name: "Dismiss note" }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
    view.rerender(<AgentNoteStrip note={undefined} onDismiss={onDismiss} />)
    expect(screen.getByRole("status").textContent).toBe("")
  })

  it("stays with its document until it is dismissed or another takes its place", () => {
    const { result, rerender } = renderHook((session: number | undefined) => useAgentNotes(session), { initialProps: 1 as number | undefined })
    act(() => { result.current.keep(1, { text: "one", from: "" }); result.current.keep(2, { text: "two", from: "" }) })
    expect(result.current.note?.text).toBe("one")
    rerender(2)
    act(() => result.current.keep(2, { text: "again", from: "" }))
    expect(result.current.note?.text).toBe("again")
    act(() => result.current.dismiss())
    expect(result.current.note).toBeUndefined()
    rerender(1)
    expect(result.current.note?.text).toBe("one")
    rerender(undefined)
    expect(result.current.note).toBeUndefined()
  })
})
