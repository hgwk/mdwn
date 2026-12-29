import { headingLineFor } from "@/lib/headings"

/** Asks the source editor on screen to put the caret on a line and bring it into
    view. A window event rather than a handle on the editor, because what asks -
    the heading jump, a search result, a link - lives outside the editor, which
    is built inside the document pane and rebuilt for every document. */
export const REVEAL_LINE_EVENT = "mdwn:reveal-line"

/** A line by number (1-based, as CodeMirror numbers lines), or a link's
    fragment, which only the editor holding the text can turn into a line. */
export type RevealTarget = { line: number } | { fragment: string }

export function requestRevealLine(line: number) {
  requestReveal({ line })
}

export function requestReveal(target: RevealTarget) {
  window.dispatchEvent(new CustomEvent<RevealTarget>(REVEAL_LINE_EVENT, { detail: target }))
}

/** A line held for the editor of a document that is still being opened, which
    does not exist yet when the line is chosen. Until then the document before
    stays in front, and its own editor may be built again - a comparison over it
    closes - so the line is only for the path it was chosen in. Not kept for
    good: one that failed to open may be opened much later for another reason. */
let held: { path: string; target: RevealTarget; until: number } | null = null
const HOLD_FOR = 60_000

export function holdRevealFor(path: string, target: number | RevealTarget) {
  held = { path, target: typeof target === "number" ? { line: target } : target, until: Date.now() + HOLD_FOR }
}

export function takeHeldReveal(path: string | undefined): RevealTarget | null {
  if (held?.path !== path) return null
  const taken = held && held.until >= Date.now() ? held.target : null
  held = null
  return taken
}

/** The held line of a document that has come without an editor. Taken: what is
    typed there moves the caret on, and coming back to it would undo that. */
export function lineHeldFor(path: string, content: string) {
  const target = held?.path === path ? takeHeldReveal(path) : null
  return target && ("line" in target ? target.line : headingLineFor(content, target.fragment))
}

/** Lets go of a held line whose document did not open after all. */
export function dropHeldReveal() {
  held = null
}
