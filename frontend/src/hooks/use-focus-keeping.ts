import { useCallback, useRef } from "react"

/**
 * A control that keeps its focus while what it does replaces the pane beside it.
 *
 * Both of MDWN's view controls sit in a strip beside the document and swap what
 * is in it, and both of the panes they swap in take the focus as they mount.
 * Measured in the running app on each: the focus was on the control, Space did
 * the thing, and the arriving pane pulled the focus over - so a second Space,
 * pressed to undo the first, typed a space into the document. "# Heading" became
 * " # Heading", in a file the reader had not chosen to edit.
 *
 * The focus is handed back only if the control had it, so a press with the mouse
 * leaves the reader wherever they were - which on WebKit is not the button, since
 * clicking one does not focus it.
 */
export function useFocusKeeping<T extends HTMLElement>() {
  const control = useRef<T>(null)

  const keepingFocus = useCallback(async (act: () => void | Promise<void>) => {
    const element = control.current
    const held = element !== null && document.activeElement === element
    await act()
    if (held && element.isConnected && document.activeElement !== element) element.focus()
  }, [])

  return { control, keepingFocus }
}
