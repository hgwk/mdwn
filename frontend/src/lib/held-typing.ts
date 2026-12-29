import { documentLocation } from "@/editor/document-location"
import { frontEditor } from "@/lib/front-editor"
import { withLineBreaksOf } from "@/lib/line-breaks"
import type { EditorView } from "@codemirror/view"

/**
 * What the reader typed for a document that was still on its way, by its path.
 * It goes in where the caret is once the document has an editor. One that comes
 * into a tab behind another, or under a comparison, has it as an unsaved edit at
 * once (use-held-typing.ts): text only this knew of was asked about by nobody.
 * Only until the opening ends; what is left of one that failed is kept by
 * unopened-typing.ts.
 */
const held = new Map<string, string>()
/** How many openings of each path are under way. */
const coming = new Map<string, number>()
/** The window has drawn a document, and it has taken its text, well within this. */
const DRAWN_MS = 200

/** Called as an opening begins; what it answers with, once it has ended. */
export function expectTyping(path: string) {
  coming.set(path, (coming.get(path) ?? 0) + 1)
  let ended = false
  return () => {
    if (ended) return
    ended = true
    window.setTimeout(() => {
      const left = (coming.get(path) ?? 1) - 1
      if (left) coming.set(path, left)
      else coming.delete(path)
    }, DRAWN_MS)
  }
}

/** The documents on their way that something has been typed for. */
export function typedOnTheWay(): string[] {
  const field = typingField()
  const paths = [...held.keys()].filter((path) => coming.has(path))
  if (field?.value) paths.push(field.dataset.typedFor!)
  return [...new Set(paths)]
}

const typingField = () => document.querySelector<HTMLTextAreaElement>("textarea[data-typed-for]")
const typingFieldOf = (path: string) => { const field = typingField(); return field?.dataset.typedFor === path ? field : null }

/** All that has been typed for it, handed over or still in the field. */
export const typedSoFar = (path: string) => (held.get(path) ?? "") + (typingFieldOf(path)?.value ?? "")

/** The same, and none of it is held any longer. */
export function takeAllTyping(path: string) {
  const text = typedSoFar(path)
  held.delete(path)
  const field = typingFieldOf(path)
  if (field) field.value = ""
  return text
}

export function deliverTyping(path: string, text: string) {
  if (!text) return
  const editor = frontEditor()
  if (editor?.state.facet(documentLocation)?.documentPath === path) typeInto(editor, text)
  else held.set(path, (held.get(path) ?? "") + text)
}

/** Text typed for it before, ahead of what has been typed since. */
export const putBackTyping = (path: string, text: string) => void held.set(path, text + (held.get(path) ?? ""))

export function takeTyping(path: string) {
  const text = held.get(path)
  held.delete(path)
  return text
}

/** Called with an editor that has just been built and put at its place. */
export function takeHeldTyping(editor: EditorView, path: string | undefined) {
  const text = path === undefined ? undefined : takeTyping(path)
  if (text !== undefined) typeInto(editor, text)
}

function typeInto(editor: EditorView, text: string) {
  editor.dispatch(editor.state.replaceSelection(withLineBreaksOf(text, editor.state.lineBreak)), { userEvent: "input.type", scrollIntoView: true })
}
