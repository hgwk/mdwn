import { useEffect, useState } from "react"

import { caretEditor } from "@/lib/front-editor"

/** Whether the caret is in a document that can be written in, for the menu
    commands that need one. */
export function useCaretInTheText(): boolean {
  const [inText, setInText] = useState(false)
  useEffect(() => {
    const look = () => setInText(caretEditor() !== null)
    // As the focus leaves, what has it next is not known yet.
    const later = () => setTimeout(look)
    look()
    document.addEventListener("focusin", look)
    document.addEventListener("focusout", later)
    return () => {
      document.removeEventListener("focusin", look)
      document.removeEventListener("focusout", later)
    }
  }, [])
  return inText
}
