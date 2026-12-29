import { useCallback, useEffect, useRef } from "react"

/**
 * A refused field has to say it was refused, and the reason has to be reachable
 * from it. The live region announces once; a reader who moves away and comes back
 * to the field, or who missed the announcement, otherwise has no way to read the
 * refusal again. The inline rename in the tree already did both, and the dialogs
 * did neither, so this is the one place that decides it.
 */
export function refusedField(refusal: string | null, reasonId: string) {
  if (!refusal) return {}
  return { "aria-invalid": true as const, "aria-describedby": reasonId }
}

/**
 * The control a refusal leaves the reader at.
 *
 * These dialogs disable their field while the write is in flight, which is right -
 * the name must not change under an operation already using it. Disabling the
 * element that has focus makes the browser drop focus to the body, and
 * re-enabling it does not bring focus back: measured in the running app, after
 * submitting ".hidden" the dialog stayed up with its refusal, the field kept the
 * name, and the active element was <body>. Outside the dialog, which is the worst
 * place for it to be - a modal takes the app's commands away, and Escape only
 * closes it from inside, so a reader who could not see the dialog had no key that
 * would answer.
 *
 * Where it goes depends on what the dialog offers. A name that will not do wants
 * the field holding it. A refused Move to Trash has no field and two buttons, so
 * it wants Cancel - the way out, and never the destructive one.
 */
export function useFocusAfterRefusal<T extends HTMLElement>(refusal: string | null) {
  const field = useRef<T>(null)
  useEffect(() => {
    if (!refusal) return
    const element = field.current
    if (!element || element.matches(":disabled")) return
    if (document.activeElement === element) return
    element.focus()
  }, [refusal])
  return field
}

/**
 * A control that gets its focus back when it stops working.
 *
 * The alert strips disable their buttons while the operation they offer is
 * running, and disabling the one the reader pressed drops the focus to the body:
 * measured in the running app, pressing "Retry save" on a read-only document left
 * the strip up with the same message and the active element on <body>, so
 * pressing it again meant tabbing in from the top of the window.
 *
 * Keyed on the work rather than on the message, because the message does not
 * change between two failed attempts - the reason it failed the first time is
 * the reason it failed again - so there is nothing there to notice. The focus
 * goes back only if this control had it, and only if it is still in the page.
 */
export function useFocusWhileWorking<T extends HTMLElement>(busy: boolean) {
  const control = useRef<T>(null)
  const takenByDisabling = useRef(false)

  // Noticed as it happens rather than sampled when the work starts. A first
  // version read document.activeElement in an effect keyed on busy, which runs
  // after React has committed - by which time the button is already disabled and
  // the focus already gone, so it recorded that it never had any.
  //
  // Listened for on the document rather than on the button, because a second
  // version attached to control.current on mount and these strips render
  // nothing until there is something to report: the ref was still null, the
  // empty dependency list meant it was never tried again, and the listener was
  // never attached at all. Both versions were measured in the running app -
  // twice showing the focus still on the body after a failed retry.
  useEffect(() => {
    const lost = (event: FocusEvent) => {
      const element = control.current
      if (element && event.target === element && element.matches(":disabled")) {
        takenByDisabling.current = true
      }
    }
    document.addEventListener("focusout", lost, true)
    return () => document.removeEventListener("focusout", lost, true)
  }, [])

  useEffect(() => {
    if (busy || !takenByDisabling.current) return
    takenByDisabling.current = false
    const element = control.current
    if (element?.isConnected && !element.matches(":disabled")) element.focus()
  }, [busy])

  return control
}

/**
 * The document a dismissed strip hands the focus back to.
 *
 * useFocusWhileWorking above covers a button that is disabled and comes back.
 * Dismissing is the other half: the button leaves the page for good, so there
 * is nothing to return the focus to and the browser drops it on the body.
 * Measured in the running app with real keystrokes - typing in a document, a
 * save failure, then Dismiss - the active element was <body> and one Tab from
 * there went to "New document" in the sidebar. The reader's place in their own
 * text was gone, which is the same consequence the comment above records for
 * the disabled case.
 *
 * Moved before the button goes rather than chased afterwards. A first version
 * waited for the last strip to disappear and then picked the focus up off the
 * body, and in the app it did nothing at all twice over: a save failure
 * dismissed on a read-only document leaves the read-only banner behind, and
 * dismissing one of two strips leaves the other, so "every strip has gone" was
 * never true at the moment the focus was dropped. Called from the dismiss
 * handler, the focus is still on the button and simply moves off it, so there
 * is no window in which nobody holds it.
 *
 * Only the reader's own press is wired to this, so it takes the focus from
 * nobody: pressing the button is already how they gave it up.
 */
export function useReturnToTheDocument<T extends HTMLElement>() {
  const region = useRef<T>(null)
  // Whichever pane is in front: the source editor's text is contenteditable,
  // and the formatted preview is a scroller made focusable so the arrow keys
  // reach it. Not a button: this app's carry a tabindex, and the one above the
  // text, on a program's note, is the one being dismissed.
  const returnFocus = useCallback(() => {
    region.current?.querySelector<HTMLElement>('[contenteditable="true"], [tabindex="0"]:not(button)')?.focus()
  }, [])
  return [region, returnFocus] as const
}
