// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { OpeningNotice } from "@/components/opening-notice"

const said = () => screen.getByRole("status").textContent
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

describe("the notice of a document on its way", () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { cleanup(); vi.useRealTimers() })

  it("says nothing of one that opens at once", () => {
    const view = render(<OpeningNotice path="/w/a.md" />)
    wait(400)
    expect(said()).toBe("")
    view.rerender(<OpeningNotice path={null} />)
    wait(1000)
    expect(said()).toBe("")
  })

  it("names one that takes longer, until it is there", () => {
    const view = render(<OpeningNotice path="/w/notes/a.md" />)
    wait(500)
    expect(said()).toBe("Opening a.md…")
    view.rerender(<OpeningNotice path={null} />)
    expect(said()).toBe("")
  })

  it("never names the one asked for before", () => {
    const view = render(<OpeningNotice path="/w/a.md" />)
    wait(500)
    view.rerender(<OpeningNotice path="/w/b.md" />)
    expect(said()).toBe("")
    wait(500)
    expect(said()).toBe("Opening b.md…")
  })

  it("says at once what else takes its time, asked to", () => {
    render(<OpeningNotice path="/w/a.md" doing="Preparing to print" after={0} />)
    wait(0)
    expect(said()).toBe("Preparing to print a.md…")
  })
})
