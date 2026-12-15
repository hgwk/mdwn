import { Compartment } from "@codemirror/state"
import { EditorView, ViewPlugin } from "@codemirror/view"

/**
 * The system's spelling check in the text, when the reader asks for it in
 * Settings, as Obsidian offers. Off unless asked: a Markdown document is full
 * of names, paths and code the checker underlines, and a Korean one more so.
 * A preference of the reader's, kept like the theme.
 */

const storageKey = "mdwn.spellcheck"
const CHANGED = "mdwn:spellcheck"

export function readSpellcheck(): boolean {
  // Off wherever there is no storage to have asked in.
  return typeof localStorage !== "undefined" && localStorage.getItem(storageKey) === "on"
}

export function storeSpellcheck(on: boolean) {
  if (on) localStorage.setItem(storageKey, "on")
  else localStorage.removeItem(storageKey)
  window.dispatchEvent(new Event(CHANGED))
}

const attributes = (on: boolean) => EditorView.contentAttributes.of({
  spellcheck: on ? "true" : "false",
  // The checker's corrections would rewrite what the reader typed.
  autocorrect: "off",
  autocapitalize: "off",
})

const setting = new Compartment()

export const spellcheck = [
  setting.of(attributes(readSpellcheck())),
  ViewPlugin.define((view) => {
    const changed = () => view.dispatch({ effects: setting.reconfigure(attributes(readSpellcheck())) })
    window.addEventListener(CHANGED, changed)
    return { destroy: () => window.removeEventListener(CHANGED, changed) }
  }),
]
