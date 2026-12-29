import { EditorView } from "@codemirror/view"
import { type RefObject, useEffect, useRef } from "react"

import { documentText } from "@/editor/file-line-breaks"
import { headingLineFor } from "@/lib/headings"
import { REVEAL_LINE_EVENT, type RevealTarget, takeHeldReveal } from "@/lib/reveal-line"

/** Puts the caret on the line the heading jump, a search result or a link asked
    for, and brings it into view. Called after the editor is built, so a line
    asked for while this document was opening wins over its remembered place. */
export function useRevealedLines(view: RefObject<EditorView | null>, path: string | undefined) {
  const pathWhenBuilt = useRef(path)
  useEffect(() => {
    const reveal = (target: RevealTarget | null | undefined) => {
      const editor = view.current
      if (!editor || !target) return
      const number = "line" in target ? target.line : headingLineFor(documentText(editor.state), target.fragment)
      if (!number || number > editor.state.doc.lines) return
      const line = editor.state.doc.line(number)
      editor.dispatch({ selection: { anchor: line.from }, effects: EditorView.scrollIntoView(line.from, { y: "start" }) })
      editor.focus()
    }
    reveal(takeHeldReveal(pathWhenBuilt.current))
    const onReveal = (event: Event) => reveal((event as CustomEvent<RevealTarget>).detail)
    window.addEventListener(REVEAL_LINE_EVENT, onReveal)
    return () => window.removeEventListener(REVEAL_LINE_EVENT, onReveal)
  }, [view])
}
