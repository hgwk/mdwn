import { useEffect, useLayoutEffect } from "react"

import { typeIntoText } from "@/editor/type-into-text"
import type { useDocumentSessions } from "@/hooks/use-document-sessions"
import { recallEditorPosition, rememberEditorPosition } from "@/lib/editor-position"
import { takeTyping } from "@/lib/held-typing"
import { lineHeldFor } from "@/lib/reveal-line"
import { reclaimTyping } from "@/lib/unopened-typing"

type Sessions = Pick<ReturnType<typeof useDocumentSessions>, "documents" | "sessionIdForPath" | "updateDocument">

/** Has what was typed for a document go into it once it is open, whether or not
    it is the one on screen, so that it is saved, copied and asked about like any
    other edit. */
export function useHeldTyping({ documents, sessionIdForPath, updateDocument }: Sessions, report: (message: string, paths: string[]) => void) {
  // Before the editor of one in front is built, which takes what is held for it.
  useLayoutEffect(() => {
    for (const { path, identity } of documents) {
      const refusal = reclaimTyping(path, identity)
      if (refusal) report(refusal, [path])
    }
  }, [documents, report])

  // After it: what is still held is for a document no editor shows. At every
  // render, as the text can be handed over in one that changes no document.
  useEffect(() => {
    for (const { path, content } of documents) {
      const text = takeTyping(path)
      const session = sessionIdForPath(path)
      if (!text || session === undefined) continue
      let top = 0
      const typed = typeIntoText(content, text, (state) => {
        const line = lineHeldFor(path, content)
        if (line && line <= state.doc.lines) {
          top = state.doc.line(line).from
          return { anchor: top, head: top }
        }
        const place = recallEditorPosition(session, state.doc.length)
        top = place?.topOffset ?? 0
        return { anchor: place?.anchor ?? 0, head: place?.head ?? 0 }
      })
      updateDocument(path, typed.content)
      rememberEditorPosition(session, { anchor: typed.caret, head: typed.caret, topOffset: top, scroll: null, documentLength: typed.length })
    }
  })
}
