import { useEffect, useRef } from "react"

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
