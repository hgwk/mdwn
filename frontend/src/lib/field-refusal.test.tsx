// @vitest-environment jsdom
import { useState } from "react"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { refusedField, useFieldAfterRefusal } from "@/lib/field-refusal"

/** Stands in for the dialogs: a field that is disabled while the write is in
    flight, and a refusal that arrives when it comes back. */
function Form({ refuseWith }: { refuseWith: string | null }) {
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<string | null>(null)
  const field = useFieldAfterRefusal<HTMLInputElement>(refusal)
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        setBusy(true)
        // The field is disabled for a turn, which is what drops the focus.
        setTimeout(() => { setBusy(false); setRefusal(refuseWith) }, 0)
      }}
    >
      <input ref={field} aria-label="Name" disabled={busy} {...refusedField(refusal, "why")} />
      <span id="why">{refusal}</span>
      <button type="submit">Create</button>
    </form>
  )
}

afterEach(cleanup)

describe("a field whose name was refused", () => {
  it("has the focus, so the reader can fix the name", async () => {
    render(<Form refuseWith="name must be one visible file or folder name" />)
    const field = screen.getByRole("textbox", { name: "Name" })
    field.focus()

    fireEvent.submit(field.closest("form")!)
    await waitFor(() => expect(screen.getByText(/one visible file/)).toBeTruthy())

    expect(document.activeElement).toBe(field)
  })

  /** Nothing was refused, so nothing is pulled anywhere - a reader who moved on
      while the write succeeded stays where they went. */
  it("is left alone when the write went through", async () => {
    render(<Form refuseWith={null} />)
    const field = screen.getByRole("textbox", { name: "Name" })
    const elsewhere = document.createElement("button")
    document.body.append(elsewhere)

    fireEvent.submit(field.closest("form")!)
    await waitFor(() => expect((field as HTMLInputElement).disabled).toBe(false))
    elsewhere.focus()
    await Promise.resolve()

    expect(document.activeElement).toBe(elsewhere)
    elsewhere.remove()
  })

  it("still says it was refused and points at the reason", () => {
    expect(refusedField("no", "why")).toEqual({ "aria-invalid": true, "aria-describedby": "why" })
    expect(refusedField(null, "why")).toEqual({})
  })
})
