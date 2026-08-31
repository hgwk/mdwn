import { shortenName, summarizeNames } from "@/lib/display-name"

/** What the reader is told when they chose Save in the unsaved-changes prompt
 *  and the save did not succeed, so the action they asked for did not happen.
 *
 *  This lands in the strip directly under the banner that already reported the
 *  failure, and it used to restate it. Measured in the running app on a document
 *  in a folder the account cannot write, the strip read:
 *
 *    “note.md” could not be saved.
 *    Cannot be written here: permission denied
 *    “note.md” could not be saved, so nothing was changed.
 *
 *  first line and last saying the same thing. save-alert.tsx guards against that
 *  and its comment says why this slipped past: the guard "only caught a detail
 *  that repeated the whole headline word for word, which no real message does".
 *  This one did, with a clause on the end.
 *
 *  So this says only what the banner cannot: that the action did not happen, and
 *  which documents stopped it - the banner reports one save issue, and closing a
 *  folder can be stopped by several. The list is bounded by the same formatter
 *  the prompt above it uses; it used to join every name with no bound, in a strip
 *  that has been made unbounded once before.
 *
 *  Past tense throughout. These strips stay until the reader dismisses them, so a
 *  sentence about how things are goes false: "Still unsaved: note.md" was left on
 *  screen after the reader chose Discard and the document closed - measured. What
 *  happened at the time stays true.
 */
export function guardedSaveFailureMessage(names: readonly string[]): string {
  if (!names.length) return "Nothing was changed."
  return `Nothing was changed. Left unsaved: ${summarizeNames(names)}`
}

/** What the reader is told when a guarded action was refused because the guard
 *  was already busy.
 *
 *  ActionBusy carries the refusal as a type, deliberately, "so the distinction
 *  cannot rot" - but the string that came with it was a note to whoever wrote it:
 *  "another action is awaiting confirmation or still running". The dialogs show
 *  displayErrorMessage(cause), so that note reached the reader. Measured in the
 *  running app: a trash requested while "Close without saving?" was open put it,
 *  lowercase and unpunctuated, inside the trash confirmation, while the strip
 *  beside it said "Answer the open prompt before continuing." for the same event.
 *
 *  Said once here, and by the thrower, which knows which of the two conditions
 *  applied - the reporter was guessing from whether a prompt happened to still be
 *  on screen by the time it ran. Past tense, because the strip it lands in stays
 *  until dismissed and the prompt it names is answered moments later.
 */
export function actionBusyMessage(promptWasOpen: boolean): string {
  return promptWasOpen
    ? "Nothing was started while another prompt was waiting for an answer."
    : "Nothing was started while another action was still running."
}

/** What the reader is told when Discard was refused because the state it was
 *  captured against had moved on.
 *
 *  Refusing is right - rolling a document back to a version that is no longer its
 *  own would put the wrong text on disk - and the refusals were written for
 *  whoever maintains this: "cannot discard a document session that has been
 *  replaced". The unsaved-changes prompt and the strip behind it both render
 *  displayErrorMessage(cause), which is how ActionBusy's note to itself turned up
 *  inside a trash confirmation.
 *
 *  Past tense, like the rest of the sentences here, because the strip stays until
 *  the reader dismisses it. */
export function discardRefusedMessage(reason: "replaced" | "no-baseline", name?: string): string {
  if (reason === "no-baseline") {
    return "Nothing was discarded, because MDWN had no saved version to go back to."
  }
  const named = name ? `\u201C${shortenName(name)}\u201D` : "The document"
  return `Nothing was discarded, because ${named} was closed and opened again while the prompt was open.`
}
