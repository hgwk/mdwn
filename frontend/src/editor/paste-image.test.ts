// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it, vi } from "vitest"

const saveImage = vi.fn()
vi.mock("../../wailsjs/go/main/App", () => ({ SaveImage: (...args: unknown[]) => saveImage(...args) }))
const { documentLocation } = await import("@/editor/document-location")
const { storePicturePlace } = await import("@/editor/picture-place")
const { markdownWriting } = await import("@/editor/markdown-writing")

const location = { workspacePath: "/w", documentPath: "/w/notes/day.md" }

function editor(doc: string, refused = vi.fn(), placed = true) {
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      selection: { anchor: doc.length },
      extensions: [markdownWriting(() => refused), placed ? documentLocation.of(location) : []],
    }),
  })
  return view
}

function paste(view: EditorView, files: File[]) {
  const event = new Event("paste", { bubbles: true, cancelable: true })
  Object.defineProperty(event, "clipboardData", { value: { files, getData: () => "" } })
  view.contentDOM.dispatchEvent(event)
  return event
}

const png = () => new File([new Uint8Array([1, 2, 3])], "image.png", { type: "image/png" })

describe("a picture pasted into a document", () => {
  afterEach(() => { document.body.innerHTML = ""; saveImage.mockReset(); storePicturePlace("beside") })

  it("is saved beside the document and embedded where the caret was", async () => {
    saveImage.mockResolvedValue("pasted-image-1.png")
    const view = editor("Look: ")

    expect(paste(view, [png()]).defaultPrevented).toBe(true)

    await vi.waitFor(() => expect(view.state.doc.toString()).toBe("Look: ![](pasted-image-1.png)"))
    expect(saveImage).toHaveBeenCalledWith("/w/notes/day.md", ".png", "AQID", false)
  })

  it("is saved in the assets folder once the reader asks for it, in an editor already open", async () => {
    saveImage.mockResolvedValue("assets/pasted-image-1.png")
    const view = editor("Look: ")
    storePicturePlace("assets")

    paste(view, [png()])

    await vi.waitFor(() => expect(view.state.doc.toString()).toBe("Look: ![](assets/pasted-image-1.png)"))
    expect(saveImage).toHaveBeenCalledWith("/w/notes/day.md", ".png", "AQID", true)
  })

  it("says so when the picture cannot be saved, and leaves the text alone", async () => {
    saveImage.mockRejectedValue(new Error("permission denied"))
    const refused = vi.fn()
    const view = editor("Look: ", refused)

    paste(view, [png()])

    await vi.waitFor(() => expect(refused).toHaveBeenCalledWith(expect.stringMatching(/permission denied/)))
    expect(view.state.doc.toString()).toBe("Look: ")
  })

  it("leaves a paste alone that holds no picture, or has nowhere to put one", () => {
    const text = new File(["x"], "a.txt", { type: "text/plain" })

    const plain = editor("a")
    const unplaced = editor("a", vi.fn(), false)
    paste(plain, [text])
    paste(unplaced, [png()])

    expect(saveImage).not.toHaveBeenCalled()
    expect([plain.state.doc.toString(), unplaced.state.doc.toString()]).toEqual(["a", "a"])
  })
})
