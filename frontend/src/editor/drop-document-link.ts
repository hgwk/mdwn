import { EditorView } from "@codemirror/view"

import { documentLocation } from "@/editor/document-location"
import { hrefBetween } from "@/editor/link-completion"
import { relativePathSegments } from "@/lib/remap-path"
import { dragPathType } from "@/lib/tree-drag"

/**
 * A document dragged from the sidebar into the text becomes a link to it where
 * it is dropped, as in Obsidian: "[name](relative/path.md)". The link is an
 * ordinary relative Markdown link; the document itself does not move.
 */
export const dropDocumentLink = EditorView.domEventHandlers({
  // The drop only arrives where the drag over it was accepted. The tree offers
  // its rows as a move, so that is the effect asked for; nothing moves.
  dragover(event, view) {
    if (view.state.readOnly || !event.dataTransfer?.types.includes(dragPathType)) return false
    event.preventDefault()
    event.dataTransfer.dropEffect = "move"
    return false
  },
  drop(event, view) {
    const path = event.dataTransfer?.getData(dragPathType)
    const location = view.state.facet(documentLocation)
    if (!path || !location || view.state.readOnly || !/\.(?:md|markdown)$/i.test(path)) return false
    const here = relativePathSegments(location.workspacePath, location.documentPath)
    const there = relativePathSegments(location.workspacePath, path)
    if (!here?.length || !there?.length) return false
    event.preventDefault()
    const at = view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head
    const name = there[there.length - 1].replace(/\.(?:md|markdown)$/i, "").replace(/[[\]]/g, "\\$&")
    const insert = `[${name}](${hrefBetween(here, there)})`
    view.dispatch({ changes: { from: at, insert }, selection: { anchor: at + insert.length }, userEvent: "input.drop" })
    view.focus()
    return true
  },
})
