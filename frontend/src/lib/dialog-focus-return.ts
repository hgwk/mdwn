/**
 * Where a dialog should hand the focus back to when it closes.
 *
 * Measured in the running app: the caret was in the document, Cmd-N opened the
 * new document dialog, Escape dismissed it, and the focus landed on the body -
 * a reader who changed their mind had to find their place again with the mouse.
 * It happened for every dialog MDWN has and whether a shortcut or a button
 * opened it, so it is not one dialog's wiring but the answer none of them gave.
 *
 * Read from a listener rather than captured when a dialog mounts, because the
 * focus has already moved by the time any effect of the dialog's could look:
 * what a dialog needs to know is the last place the reader was that was not
 * inside one, and that is only knowable from before it opened.
 *
 * jsdom hands the focus back on its own, so this cannot be guarded by rendering
 * a dialog in a test - only the answer it will be given can be.
 *
 * Watching starts when this module is first imported, which is at app start,
 * because a listener installed when the first dialog renders is already too
 * late: the only focus it would ever have seen by then is the dialog's own.
 */

const insideADialog = "[role=dialog],[role=alertdialog],[data-slot=dialog-content]"

let lastOutside: HTMLElement | null = null
let watching = false

export function watchFocusOutsideDialogs() {
  if (watching) return
  watching = true
  // Captured on the way down, so a dialog's own handlers cannot stop it first.
  document.addEventListener("focusin", (event) => {
    const target = event.target
    if (!(target instanceof HTMLElement) || target === document.body) return
    if (target.closest(insideADialog)) return
    lastOutside = target
  }, true)
}

export function focusToReturnTo(): HTMLElement | null {
  return lastOutside?.isConnected ? lastOutside : null
}

if (typeof document !== "undefined") watchFocusOutsideDialogs()
