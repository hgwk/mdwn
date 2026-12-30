import { EditorView } from "@codemirror/view"

import { SaveImage } from "../../wailsjs/go/main/App"
import { documentLocation } from "@/editor/document-location"
import { readPicturePlace } from "@/editor/picture-place"
import { displayErrorMessage } from "@/lib/go-error-message"
import { t } from "@/lib/i18n"

/** The picture types the workspace draws, by the type the clipboard names. */
const extensions: Record<string, string> = {
  "image/apng": ".apng", "image/avif": ".avif", "image/bmp": ".bmp", "image/gif": ".gif",
  "image/jpeg": ".jpg", "image/png": ".png", "image/svg+xml": ".svg", "image/webp": ".webp",
}

/** The files among these that go into a document as pictures. */
export const picturesIn = (files: FileList | undefined) => [...(files ?? [])].filter((file) => extensions[file.type])

type Refusal = () => ((message: string) => void) | undefined

/**
 * A picture pasted or dropped into a document is written beside it, or in the
 * assets folder there, as a file of its own, and the document gets the line that
 * embeds it, as Obsidian does. The document holds only that line: the picture is
 * an ordinary file in the folder, where any other editor finds it too.
 */
export function pasteImages(refused: Refusal) {
  const take = (view: EditorView, files: FileList | undefined, at: number, event: Event) => {
    const location = view.state.facet(documentLocation)
    const pictures = picturesIn(files)
    if (!location || view.state.readOnly || !pictures.length) return false
    event.preventDefault()
    void embed(view, location.documentPath, pictures, at, refused)
    return true
  }
  return EditorView.domEventHandlers({
    paste: (event, view) => take(view, event.clipboardData?.files, view.state.selection.main.head, event),
    drop: (event, view) => take(view, event.dataTransfer?.files,
      view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head, event),
  })
}

async function embed(view: EditorView, documentPath: string, pictures: File[], at: number, refused: Refusal) {
  const before = view.state.doc
  const lines: string[] = []
  for (const picture of pictures) {
    try {
      const path = await SaveImage(documentPath, extensions[picture.type], await base64Of(picture), readPicturePlace() === "assets")
      lines.push(`![](${path})`)
    } catch (error) {
      refused()?.(t("The picture could not be saved: {why}", { why: displayErrorMessage(error) }))
    }
  }
  if (!lines.length) return
  // The editor may have gone, or been locked, while the files were written.
  // The pictures are in the folder all the same, and the reader is told where,
  // rather than left with files nothing links to and no word of them.
  if (!view.dom.isConnected || view.state.readOnly) {
    refused()?.(t("The picture was saved but not linked, because the document changed first: {links}", { links: lines.join(" ") }))
    return
  }
  // Typing while the files were written moved what "at" pointed to; the caret
  // is then the better place.
  const from = view.state.doc === before ? at : view.state.selection.main.head
  const insert = lines.join(view.state.lineBreak)
  view.dispatch({
    changes: { from, insert },
    selection: { anchor: from + insert.length },
    scrollIntoView: true,
    userEvent: "input.paste",
  })
}

function base64Of(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}
