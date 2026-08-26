// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const { createPreview } = vi.hoisted(() => ({ createPreview: vi.fn() }))
vi.mock("@/editor/create-editor", () => ({ createMarkdownPreview: createPreview }))

import { MarkdownEditor } from "@/components/markdown-editor"
import { PREVIEW_PANE_CLASS } from "@/editor/preview-markup"
import { SOURCE_END, SOURCE_START } from "@/lib/preview-copy"

const source = "# Heading\n\nBody with **bold**.\n"

/** The renderer is stood in for; what is under test is the pane above it, which
    is where both ways out of the preview are answered. */
function preview(root: HTMLElement) {
  root.innerHTML = `<div class="mdwn-preview"><h1 ${SOURCE_START}="0" ${SOURCE_END}="9">Heading</h1><p ${SOURCE_START}="11" ${SOURCE_END}="30">Body with bold.</p></div>`
  return { source, update: vi.fn(), destroy: vi.fn(async () => {}) }
}

async function showPreview() {
  createPreview.mockImplementation(async (root: HTMLElement) => preview(root))
  const view = render(<MarkdownEditor documentSession={1} content={source} mode="formatted" onChange={() => {}} />)
  const pane = await waitFor(() => {
    const found = view.container.querySelector<HTMLElement>(`.${PREVIEW_PANE_CLASS}`)
    if (!found?.querySelector("p")) throw new Error("not built yet")
    return found
  })
  const paragraph = pane.querySelector("p")!
  const range = document.createRange()
  range.selectNodeContents(paragraph)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  return pane
}

afterEach(() => { cleanup(); createPreview.mockReset() })

/** Two ways text leaves this pane, and they have to agree about what the document
    is. Copying was answered first and dragging was not, which would have left the
    same selection meaning Markdown down one pipe and the rendering down the other. */
describe("text leaving the formatted preview", () => {
  it("is Markdown when it is copied", async () => {
    const pane = await showPreview()
    const written: Record<string, string> = {}

    fireEvent.copy(pane, { clipboardData: { setData: (kind: string, value: string) => { written[kind] = value } } })

    expect(written["text/plain"]).toBe("Body with **bold**.")
  })

  it("is Markdown when it is dragged", async () => {
    const pane = await showPreview()
    const written: Record<string, string> = {}

    fireEvent.dragStart(pane, { dataTransfer: { setData: (kind: string, value: string) => { written[kind] = value } } })

    expect(written["text/plain"]).toBe("Body with **bold**.")
  })

  it("leaves a selection it cannot place to the browser", async () => {
    const pane = await showPreview()
    window.getSelection()!.removeAllRanges()
    const written: Record<string, string> = {}

    fireEvent.copy(pane, { clipboardData: { setData: (kind: string, value: string) => { written[kind] = value } } })

    expect(written).toEqual({})
  })
})
