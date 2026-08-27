// @vitest-environment jsdom
import { useState } from "react"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { refusedField, useFocusAfterRefusal, useFocusWhileWorking } from "@/lib/field-refusal"

/** Stands in for the dialogs: a field that is disabled while the write is in
    flight, and a refusal that arrives when it comes back. */
function Form({ refuseWith }: { refuseWith: string | null }) {
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<string | null>(null)
  const field = useFocusAfterRefusal<HTMLInputElement>(refusal)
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

  /** Not only a field. A refused Move to Trash has no field and two buttons, and
      the one the reader pressed is the destructive one - so the focus goes to the
      way out. Measured in the running app before this: trashing a document inside
      a read-only folder left the alert up with its reason and the active element
      on <body>, in a dialog whose only exits are those two buttons and Escape. */
  it("can be pointed at a button when there is no field", async () => {
    function Alert() {
      const [busy, setBusy] = useState(false)
      const [refusal, setRefusal] = useState<string | null>(null)
      const wayOut = useFocusAfterRefusal<HTMLButtonElement>(refusal)
      return (
        <div>
          <button ref={wayOut} type="button" disabled={busy}>Cancel</button>
          <button
            type="button"
            disabled={busy}
            onClick={() => { setBusy(true); setTimeout(() => { setBusy(false); setRefusal("you do not have permission") }, 0) }}
          >
            Move to Trash
          </button>
          <span role="alert">{refusal}</span>
        </div>
      )
    }
    render(<Alert />)
    const act = screen.getByRole("button", { name: "Move to Trash" })
    act.focus()

    fireEvent.click(act)
    await waitFor(() => expect(screen.getByText(/permission/)).toBeTruthy())

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }))
  })

})

/** The strips are not dialogs: the message stays the same between two failed
    attempts, so there is no new refusal to notice. What changes is that the
    button stops working, and that is what it watches. */
describe("a button disabled while it works", () => {
  function Strip() {
    const [busy, setBusy] = useState(false)
    const [attempts, setAttempts] = useState(0)
    const retry = useFocusWhileWorking<HTMLButtonElement>(busy)
    return (
      <div>
        <button
          ref={retry}
          type="button"
          disabled={busy}
          onClick={() => { setBusy(true); setTimeout(() => { setBusy(false); setAttempts((n) => n + 1) }, 0) }}
        >
          Retry save
        </button>
        <span>attempts {attempts}</span>
      </div>
    )
  }

  it("takes its focus back when it is done", async () => {
    render(<Strip />)
    const retry = screen.getByRole("button", { name: "Retry save" })
    retry.focus()

    fireEvent.click(retry)
    await waitFor(() => expect(screen.getByText("attempts 1")).toBeTruthy())

    expect(document.activeElement).toBe(retry)
  })

  it("does so again on a second attempt that fails the same way", async () => {
    render(<Strip />)
    const retry = screen.getByRole("button", { name: "Retry save" })
    retry.focus()
    fireEvent.click(retry)
    await waitFor(() => expect(screen.getByText("attempts 1")).toBeTruthy())

    fireEvent.click(retry)
    await waitFor(() => expect(screen.getByText("attempts 2")).toBeTruthy())

    expect(document.activeElement).toBe(retry)
  })

  /** The strips render nothing until there is something to report, so the control
      is not there when the hook mounts. A version that attached its listener to
      the ref on mount never attached it at all. */
  it("works for a control that only appears later", async () => {
    function Late() {
      const [shown, setShown] = useState(false)
      const [busy, setBusy] = useState(false)
      const [attempts, setAttempts] = useState(0)
      const retry = useFocusWhileWorking<HTMLButtonElement>(busy)
      if (!shown) return <button type="button" onClick={() => setShown(true)}>Show</button>
      return (
        <div>
          <button
            ref={retry}
            type="button"
            disabled={busy}
            onClick={() => { setBusy(true); setTimeout(() => { setBusy(false); setAttempts((n) => n + 1) }, 0) }}
          >
            Retry save
          </button>
          <span>attempts {attempts}</span>
        </div>
      )
    }
    render(<Late />)
    fireEvent.click(screen.getByRole("button", { name: "Show" }))
    const retry = screen.getByRole("button", { name: "Retry save" })
    retry.focus()

    fireEvent.click(retry)
    await waitFor(() => expect(screen.getByText("attempts 1")).toBeTruthy())

    expect(document.activeElement).toBe(retry)
  })

  /** Only if it had the focus. A press with the mouse leaves the reader where
      they were, which on WebKit is not the button. */
  it("does not reach for the focus it never had", async () => {
    render(<Strip />)
    const elsewhere = document.createElement("input")
    document.body.append(elsewhere)
    elsewhere.focus()

    fireEvent.click(screen.getByRole("button", { name: "Retry save" }))
    await waitFor(() => expect(screen.getByText("attempts 1")).toBeTruthy())

    expect(document.activeElement).toBe(elsewhere)
    elsewhere.remove()
  })
})

