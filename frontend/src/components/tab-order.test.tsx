// @vitest-environment jsdom
import { act, cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { TabBar } from "@/components/tab-bar"
import { moveTab } from "@/lib/tab-order"
import type { DocumentSession } from "@/types"

const documents = ["alpha", "bravo", "charlie"].map((name) => ({
  name: `${name}.md`, path: `/w/${name}.md`, content: "", version: "v1", dirty: false,
})) as DocumentSession[]

let type = () => {}

function Strip({ onActivate }: { onActivate: (path: string) => void }) {
  const [order, setOrder] = useState(documents)
  type = () => setOrder((current) => current.map((each) => ({ ...each, content: `${each.content}x` })))
  return <TabBar documents={order} activePath="/w/bravo.md" onActivate={onActivate} onClose={vi.fn()}
    onMove={(path, slot) => setOrder((current) => moveTab(current, path, slot))} />
}

const order = () => screen.getAllByRole("tab").map((tab) => tab.textContent)
const tab = (name: string) => screen.getByRole("tab", { name })
const show = () => { const onActivate = vi.fn(); render(<Strip onActivate={onActivate} />); return onActivate }

describe("moveTab", () => {
  it("puts the tab before the slot it was dropped at", () => {
    const names = (slot: number, path = "/w/alpha.md") => moveTab(documents, path, slot).map((each) => each.name[0]).join("")
    expect([0, 1, 2, 3].map((slot) => names(slot))).toEqual(["abc", "abc", "bac", "bca"])
    expect(names(0, "/w/charlie.md")).toBe("cab")
    expect(moveTab(documents, "/w/alpha.md", 1)).toBe(documents)
    expect(moveTab(documents, "/w/gone.md", 0)).toBe(documents)
  })
})

describe("putting the tabs in another order", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
    // jsdom lays nothing out: each tab is 100 wide, in the order drawn.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const at = [...this.parentElement?.children ?? []].indexOf(this)
      return { left: at * 100, right: at * 100 + 100, width: 100, top: 0, bottom: 50, height: 50, x: at * 100, y: 0, toJSON: () => {} }
    })
  })
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  const transfer = (types: Record<string, string> = {}) => {
    const data = new Map(Object.entries(types))
    return { effectAllowed: "", dropEffect: "", setData: (type: string, value: string) => void data.set(type, value), getData: (type: string) => data.get(type) ?? "", get types() { return [...data.keys()] } }
  }
  const over = (kind: "dragOver" | "drop", x: number, dataTransfer: unknown) => {
    const event = createEvent[kind](screen.getByRole("tablist"), { dataTransfer })
    Object.defineProperty(event, "clientX", { value: x })
    fireEvent(screen.getByRole("tablist"), event)
    return event
  }

  it("moves a dragged tab to where it is dropped, showing where that is", () => {
    show()
    const dataTransfer = transfer()
    fireEvent.dragStart(tab("alpha"), { dataTransfer })
    over("dragOver", 290, dataTransfer)
    expect(screen.getByTestId("tab-drop-slot")).toBeTruthy()
    over("drop", 290, dataTransfer)
    expect(order()).toEqual(["bravo", "charlie", "alpha"])
    expect(screen.queryByTestId("tab-drop-slot")).toBeNull()
  })

  it("leaves other drags alone", () => {
    show()
    const file = transfer({ "text/plain": "/w/alpha.md" })
    expect(over("dragOver", 290, file).defaultPrevented).toBe(false)
    over("drop", 290, file)
    expect(order()).toEqual(["alpha", "bravo", "charlie"])
  })

  it("moves the focused tab with Option and an arrow, keeping the focus and saying where it is", () => {
    const onActivate = show()
    act(() => tab("bravo").focus())
    fireEvent.keyDown(tab("bravo"), { key: "ArrowLeft", altKey: true })
    expect(order()).toEqual(["bravo", "alpha", "charlie"])
    expect(document.activeElement).toBe(tab("bravo"))
    expect(screen.getByRole("status").textContent).toBe("bravo, tab 1 of 3")
    fireEvent.keyDown(tab("bravo"), { key: "ArrowLeft", altKey: true })
    expect(order()).toEqual(["bravo", "alpha", "charlie"])
    fireEvent.keyDown(tab("bravo"), { key: "ArrowRight", altKey: true })
    fireEvent.keyDown(tab("bravo"), { key: "ArrowRight", altKey: true })
    expect(order()).toEqual(["alpha", "charlie", "bravo"])
    expect(document.activeElement).toBe(tab("bravo"))
    expect(onActivate).not.toHaveBeenCalled()
  })

  it("does not take the focus back from the text once the move is done", () => {
    show()
    act(() => tab("bravo").focus())
    fireEvent.keyDown(tab("bravo"), { key: "ArrowLeft", altKey: true })
    act(() => tab("bravo").blur())
    act(() => type())
    expect(document.activeElement).toBe(document.body)
  })

  it("leaves Command+Option+arrow to going back and forward", () => {
    const onActivate = show()
    fireEvent.keyDown(tab("bravo"), { key: "ArrowLeft", altKey: true, metaKey: true })
    expect(order()).toEqual(["alpha", "bravo", "charlie"])
    expect(onActivate).not.toHaveBeenCalled()
  })

  it("moves from the tab's menu, where the ends cannot go further", async () => {
    show()
    fireEvent.contextMenu(tab("alpha"))
    expect((await screen.findByRole("menuitem", { name: "Move Left" })).getAttribute("aria-disabled")).toBe("true")
    fireEvent.click(screen.getByRole("menuitem", { name: "Move Right" }))
    expect(order()).toEqual(["bravo", "alpha", "charlie"])
  })
})
