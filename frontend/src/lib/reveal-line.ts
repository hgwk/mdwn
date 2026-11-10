/** Asks the source editor on screen to put the caret on a line and bring it into
    view. A window event rather than a handle on the editor, because what asks -
    the heading jump, a search result, a link - lives outside the editor, which
    is built inside the document pane and rebuilt for every document. */
export const REVEAL_LINE_EVENT = "mdwn:reveal-line"

/** A line by number (1-based, as CodeMirror numbers lines), or a link's
    fragment, which only the editor holding the text can turn into a line. */
export type RevealTarget = { line: number } | { fragment: string }

/** Kept as the name the detail had before fragments were added. */
export type RevealLineDetail = RevealTarget

export function requestRevealLine(line: number) {
  requestReveal({ line })
}

export function requestReveal(target: RevealTarget) {
  window.dispatchEvent(new CustomEvent<RevealTarget>(REVEAL_LINE_EVENT, { detail: target }))
}

/** A line held for the next editor to be built, for a document that is still
    being opened: its editor does not exist yet when the line is chosen, and
    measured in the running app, not yet when the document became the active one
    either. Kept briefly, so a document that failed to open does not hand its
    line to whichever one the reader opens next. */
let held: { target: RevealTarget; until: number } | null = null
const HOLD_FOR = 3000

export function holdRevealForNextEditor(target: number | RevealTarget) {
  held = { target: typeof target === "number" ? { line: target } : target, until: Date.now() + HOLD_FOR }
}

export function takeHeldReveal(): RevealTarget | null {
  const taken = held && held.until >= Date.now() ? held.target : null
  held = null
  return taken
}

/** Lets go of a held line whose document did not open after all. */
export function dropHeldReveal() {
  held = null
}
