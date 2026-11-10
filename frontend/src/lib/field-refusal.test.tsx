// @vitest-environment jsdom
import { useState } from "react"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { refusedField, useFocusAfterRefusal, useFocusWhileWorking, useReturnToTheDocument } from "@/lib/field-refusal"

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
    render(<Form refuseWith="a name cannot begin with a dot" />)
    const field = screen.getByRole("textbox", { name: "Name" })
    field.focus()

    fireEvent.submit(field.closest("form")!)
    await waitFor(() => expect(screen.getByText(/cannot begin with a dot/)).toBeTruthy())

    // The focus moves in an effect after the text is drawn; under a loaded run
    // it had not always moved yet when this was read.
    await waitFor(() => expect(document.activeElement).toBe(field))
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

    // The focus moves in an effect after the text is drawn; under a loaded run
    // it had not always moved yet when this was read.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" })))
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

    // The focus moves in an effect after the text is drawn; under a loaded run
    // it had not always moved yet when this was read.
    await waitFor(() => expect(document.activeElement).toBe(retry))
  })

  it("does so again on a second attempt that fails the same way", async () => {
    render(<Strip />)
    const retry = screen.getByRole("button", { name: "Retry save" })
    retry.focus()
    fireEvent.click(retry)
    await waitFor(() => expect(screen.getByText("attempts 1")).toBeTruthy())

    fireEvent.click(retry)
    await waitFor(() => expect(screen.getByText("attempts 2")).toBeTruthy())

    // The focus moves in an effect after the text is drawn; under a loaded run
    // it had not always moved yet when this was read.
    await waitFor(() => expect(document.activeElement).toBe(retry))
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

    // The focus moves in an effect after the text is drawn; under a loaded run
    // it had not always moved yet when this was read.
    await waitFor(() => expect(document.activeElement).toBe(retry))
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

  /** One ref per action, not one for the strip. Whichever the reader pressed is
      the one that stopped working and the one they are looking at - the save
      alert offers up to four, and covering two of them was how this was first
      left. */
  it("brings back the one that was pressed, not the first one", async () => {
    function Pair() {
      const [busy, setBusy] = useState(false)
      const [done, setDone] = useState(0)
      const keep = useFocusWhileWorking<HTMLButtonElement>(busy)
      const disk = useFocusWhileWorking<HTMLButtonElement>(busy)
      const work = () => { setBusy(true); setTimeout(() => { setBusy(false); setDone((n) => n + 1) }, 0) }
      return (
        <div>
          <button ref={keep} type="button" disabled={busy} onClick={work}>Keep mine</button>
          <button ref={disk} type="button" disabled={busy} onClick={work}>Use the disk copy</button>
          <span>done {done}</span>
        </div>
      )
    }
    render(<Pair />)
    const second = screen.getByRole("button", { name: "Use the disk copy" })
    second.focus()

    fireEvent.click(second)
    await waitFor(() => expect(screen.getByText("done 1")).toBeTruthy())

    // The focus moves in an effect after the text is drawn; under a loaded run
    // it had not always moved yet when this was read.
    await waitFor(() => expect(document.activeElement).toBe(second))
  })

})

/** The other half of the same problem. useFocusWhileWorking covers a button
    that is disabled; dismissing a strip removes the button for good, so there is
    nothing left to give the focus back to. Measured in the running app with real
    keystrokes: typing in a document, hitting a save failure, pressing the
    strip's Dismiss left the active element on <body>, and one Tab from there
    went to "New document" in the sidebar - the reader's place in their own text
    was gone. */
describe("a strip the reader dismisses", () => {
  function Pane({ pane }: { pane: "source" | "formatted" }) {
    const [shown, setShown] = useState(true)
    const [region, returnToTheDocument] = useReturnToTheDocument<HTMLDivElement>()
    return (
      <div>
        {shown && (
          <button
            type="button"
            aria-label="Dismiss save failure"
            onClick={() => { returnToTheDocument(); setShown(false) }}
          >
            x
          </button>
        )}
        <div ref={region}>
          {pane === "source"
            ? <div contentEditable aria-label="Markdown source" suppressContentEditableWarning />
            : <div tabIndex={0} aria-label="Formatted Markdown preview" />}
        </div>
      </div>
    )
  }

  it("hands the focus to the text the strip sat above", () => {
    render(<Pane pane="source" />)
    const dismiss = screen.getByRole("button", { name: "Dismiss save failure" })
    dismiss.focus()

    fireEvent.click(dismiss)

    expect(document.activeElement).toBe(screen.getByLabelText("Markdown source"))
  })

  it("hands it to the formatted pane when that is the one in front", () => {
    render(<Pane pane="formatted" />)

    fireEvent.click(screen.getByRole("button", { name: "Dismiss save failure" }))

    expect(document.activeElement).toBe(screen.getByLabelText("Formatted Markdown preview"))
  })

  /** The strip is dismissed before the focus is moved in the other order, and
      then there is a moment with nobody holding it. This is the ordering, not a
      preference. */
  it("never leaves the focus on the body in between", () => {
    render(<Pane pane="source" />)
    const seen: string[] = []
    document.addEventListener("focusout", () => seen.push(document.activeElement?.tagName ?? "none"), true)

    fireEvent.click(screen.getByRole("button", { name: "Dismiss save failure" }))

    expect(seen).not.toContain("BODY")
    expect(document.activeElement).not.toBe(document.body)
  })
})
