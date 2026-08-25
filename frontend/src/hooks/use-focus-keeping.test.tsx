// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { useFocusKeeping } from "@/hooks/use-focus-keeping"

function Control({ act }: { act: () => void | Promise<void> }) {
  const { control, keepingFocus } = useFocusKeeping<HTMLButtonElement>()
  return <button ref={control} type="button" onClick={() => void keepingFocus(act)}>Do it</button>
}

afterEach(cleanup)

describe("a control that keeps its focus", () => {
  it("takes the focus back from whatever its work handed it to", async () => {
    const thief = document.createElement("input")
    document.body.append(thief)
    render(<Control act={async () => { thief.focus() }} />)
    const button = screen.getByRole("button", { name: "Do it" })
    button.focus()

    fireEvent.click(button)
    await waitFor(() => expect(document.activeElement).toBe(button))

    thief.remove()
  })

  /** Only if it had the focus. A press with the mouse leaves the reader wherever
      they were, which on WebKit is not the button - clicking one does not focus
      it - so reaching for the focus here would move them somewhere they never
      asked to go. */
  it("does not reach for the focus it never had", async () => {
    const elsewhere = document.createElement("input")
    document.body.append(elsewhere)
    render(<Control act={async () => {}} />)
    elsewhere.focus()

    fireEvent.click(screen.getByRole("button", { name: "Do it" }))
    await Promise.resolve()

    expect(document.activeElement).toBe(elsewhere)
    elsewhere.remove()
  })

  // A control that its own work removed cannot be focused again.
  it("does not reach for a control that has gone", async () => {
    const view = render(<Control act={async () => {}} />)
    const button = screen.getByRole("button", { name: "Do it" })
    button.focus()

    fireEvent.click(button)
    view.unmount()
    await Promise.resolve()

    expect(document.activeElement).toBe(document.body)
  })
})
