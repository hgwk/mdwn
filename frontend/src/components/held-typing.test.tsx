// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { EditorView } from "@codemirror/view"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { DOCUMENT_PANEL_ID } from "@/components/tab-bar"
import { CreateDocumentDialog } from "@/components/create-document-dialog"
import { HeldTyping } from "@/components/held-typing"
import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { deliverTyping } from "@/lib/held-typing"
import { holdRevealFor } from "@/lib/reveal-line"

const written = vi.fn<(path: string, content: string) => void>()
beforeEach(() => written.mockClear())
afterEach(cleanup)

/** The pane with one document in front and, perhaps, another on its way. */
function Pane({ front, content, opening, onStay }: { front: string | null; content: string; opening: string | null; onStay?: () => void }) {
  return (
    <section id={DOCUMENT_PANEL_ID} role="tabpanel">
      {opening && <HeldTyping key={opening} path={opening} onTyped={(text) => deliverTyping(opening, text)} onStay={onStay} />}
      {front && (
        <SourceMarkdownEditor key={front} documentSession={undefined} content={content} documents={[]}
          location={{ workspacePath: "/w", documentPath: front }} onChange={(text) => written(front, text)} />
      )}
    </section>
  )
}
/** Where the focus is, as keys go there. */
const type = (words: string) => { (document.activeElement as HTMLTextAreaElement).value += words }
const text = () => document.querySelector<HTMLElement>(".cm-content")!

function choosingAnother(content = "front\n") {
  const onStay = vi.fn()
  const { rerender } = render(<Pane front="/w/front.md" content={content} opening={null} />)
  act(() => text().focus())
  rerender(<Pane front="/w/front.md" content={content} opening="/w/slow.md" onStay={onStay} />)
  return {
    onStay,
    arrives: (there: string) => rerender(<Pane front="/w/slow.md" content={there} opening={null} />),
    fails: () => rerender(<Pane front="/w/front.md" content={content} opening={null} />),
  }
}

const pasted = (types: string[], words = "") => ({
  clipboardData: { files: types.map((type) => new File(["x"], "x", { type })), getData: () => words },
})

it("says that a picture pasted for a document on its way was not taken, and leaves words to the field", () => {
  const onRefused = vi.fn()
  render(<HeldTyping path="/w/slow.md" onTyped={() => {}} onRefused={onRefused} />)
  const field = document.activeElement!
  // What is not prevented the field does itself, as with any words.
  expect(fireEvent.paste(field, pasted([], "words"))).toBe(true)
  expect(fireEvent.paste(field, pasted(["application/pdf"]))).toBe(true)
  expect(onRefused).not.toHaveBeenCalled()
  expect(fireEvent.paste(field, pasted(["image/png", "image/jpeg"], "words"))).toBe(true)
  expect(onRefused.mock.calls).toEqual([["The picture was not put into “slow.md”, which was still opening. Paste it again once it is open."]])
})

it("says so of a document being made too", async () => {
  const onRefused = vi.fn()
  render(<CreateDocumentDialog open workspacePath="/w" onOpenChange={() => {}} onRefused={onRefused} onCreate={() => new Promise(() => {})} />)
  fireEvent.change(screen.getByRole("textbox", { name: "Document name" }), { target: { value: "new" } })
  await act(async () => { fireEvent.submit(document.querySelector("form")!) })
  fireEvent.paste(document.querySelector("textarea")!, pasted(["image/png"]))
  expect(onRefused.mock.calls).toEqual([[expect.stringContaining("“new.md”")]])
})

it("puts what is typed for a document on its way into that one, and not the one before", () => {
  const { arrives } = choosingAnother()
  type("words\nmore ")
  arrives("slow\n")
  expect(written.mock.calls).toEqual([["/w/slow.md", "words\nmore slow\n"]])
  expect(document.activeElement).toBe(text())
})

it("writes them with the line breaks of that file", () => {
  const { arrives } = choosingAnother()
  type("a\nb")
  arrives("one\r\ntwo\r\n")
  expect(written).toHaveBeenCalledWith("/w/slow.md", "a\r\nbone\r\ntwo\r\n")
})

it("puts them at the line the document was opened at", () => {
  holdRevealFor("/w/slow.md", 2)
  const { arrives } = choosingAnother()
  type("here ")
  arrives("one\ntwo\n")
  expect(written).toHaveBeenCalledWith("/w/slow.md", "one\nhere two\n")
})

it("keeps the focus when a dialog that closes gives it back to the text", () => {
  choosingAnother()
  const field = document.activeElement
  expect(field?.tagName).toBe("TEXTAREA")
  act(() => text().focus())
  expect(document.activeElement).toBe(field)
})

it("lets the reader go on in the document in front", () => {
  const { onStay } = choosingAnother()
  fireEvent.pointerDown(text())
  act(() => text().focus())
  expect(onStay).toHaveBeenCalledOnce()
  expect(document.activeElement).toBe(text())
})

it("goes back to the text with Escape, and when the document could not be opened", () => {
  const { onStay, fails } = choosingAnother()
  fireEvent.keyDown(document.activeElement!, { key: "Escape" })
  expect(onStay).toHaveBeenCalledOnce()
  fails()
  expect(document.activeElement).toBe(text())
  expect(written).not.toHaveBeenCalled()
})

it("leaves the focus with a control the reader is on", () => {
  render(<button>Sidebar</button>)
  screen.getByRole("button").focus()
  render(<Pane front="/w/front.md" content="" opening="/w/slow.md" />)
  expect(document.activeElement).toBe(screen.getByRole("button"))
})

it("puts what is typed while a document is being made into that one", async () => {
  let made = (_: string) => {}
  const making = new Promise<string>((resolve) => { made = resolve })
  render(<CreateDocumentDialog open workspacePath="/w" onOpenChange={() => {}} onCreate={() => making} />)
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "fresh" } })
  fireEvent.submit(screen.getByRole("textbox").closest("form")!)
  expect(document.activeElement?.tagName).toBe("TEXTAREA")
  type("first words")
  await act(async () => { made("/w/fresh.md") })
  render(<Pane front="/w/fresh.md" content="" opening={null} />)
  expect(written.mock.calls).toEqual([["/w/fresh.md", "first words"]])
})

it("leaves a syllable still being composed in the document it was begun in, once", () => {
  const { rerender } = render(<Pane front="/w/front.md" content="front" opening={null} />)
  act(() => text().focus())
  const editor = EditorView.findFromDOM(text())!
  act(() => {
    text().dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }))
    // As an input method writes: into the page, for the editor to read back.
    for (const syllable of ["하", "한"]) {
      document.querySelector(".cm-line")!.textContent = `front${syllable}`
      ;(editor as unknown as { observer: { flush: () => void } }).observer.flush()
    }
  })
  expect(editor.composing).toBe(true)
  rerender(<Pane front="/w/next.md" content="next" opening={null} />)
  expect(written.mock.calls).toEqual([["/w/front.md", "front한"]])
  expect(EditorView.findFromDOM(text())!.state.doc.toString()).toBe("next")
})

it("waits for a syllable being composed before it leaves the dialog", async () => {
  vi.useFakeTimers({ now: Date.now() + 3_600_000 })
  const closed = vi.fn()
  let made = (_: string) => {}
  const making = new Promise<string>((resolve) => { made = resolve })
  render(<CreateDocumentDialog open workspacePath="/w" onOpenChange={closed} onCreate={() => making} />)
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "fresh" } })
  fireEvent.submit(screen.getByRole("textbox").closest("form")!)
  const field = document.activeElement!
  field.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }))
  field.dispatchEvent(new CompositionEvent("compositionupdate", { bubbles: true }))
  await act(async () => { made("/w/composed.md"); await vi.advanceTimersByTimeAsync(900) })
  expect(closed).not.toHaveBeenCalled()
  await act(async () => { await vi.advanceTimersByTimeAsync(100) })
  expect(closed).toHaveBeenCalledWith(false)
  vi.useRealTimers()
})

it("keeps what was typed for a new document through a name that is refused", async () => {
  const onCreate = vi.fn<() => Promise<string>>().mockRejectedValueOnce("“fresh.md” already exists").mockResolvedValueOnce("/w/second.md")
  render(<CreateDocumentDialog open workspacePath="/w" onOpenChange={() => {}} onCreate={onCreate} />)
  const submit = async (name: string) => {
    fireEvent.change(screen.getByRole("textbox"), { target: { value: name } })
    fireEvent.submit(screen.getByRole("textbox").closest("form")!)
    type("words ")
    await act(async () => {})
  }
  await submit("fresh")
  await submit("second")
  render(<Pane front="/w/second.md" content="" opening={null} />)
  expect(written.mock.calls).toEqual([["/w/second.md", "words words "]])
})

it("goes back to the text when what it waited for was chosen in a dialog that has closed", () => {
  const { rerender } = render(<Pane front="/w/front.md" content="front" opening={null} />)
  const dialog = document.body.appendChild(document.createElement("div"))
  dialog.setAttribute("role", "dialog")
  const field = dialog.appendChild(document.createElement("input"))
  field.focus()
  rerender(<Pane front="/w/front.md" content="front" opening="/w/refused.md" onStay={() => {}} />)
  expect(document.activeElement?.tagName).toBe("TEXTAREA")
  dialog.remove()
  rerender(<Pane front="/w/front.md" content="front" opening={null} />)
  expect(document.activeElement).toBe(text())
})

it("keeps the focus at Tab, which would leave for a button", () => {
  choosingAnother()
  expect(fireEvent.keyDown(document.activeElement!, { key: "Tab" })).toBe(false)
})
