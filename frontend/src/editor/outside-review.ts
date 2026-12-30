import { type ChangeSpec, type EditorState, Prec, StateEffect, StateField, Text } from "@codemirror/state"
import { EditorView, keymap, showTooltip } from "@codemirror/view"

import { afterEdit, type OutsideChange, outsideChanges, setOutsideChanges } from "@/editor/outside-changes"
import { t } from "@/lib/i18n"

/**
 * One change from outside, looked at by itself: what stood there before, to be
 * put back, or the change to be kept. Opened by pressing its mark in the margin,
 * or by going from one change to the next.
 *
 * Putting back is an edit of the reader's own. Undo takes it back, and it is
 * saved like any other, which is how the program that made the change learns of it.
 */

/** Opens the card of the change that begins here, or closes the one open. */
export const reviewChange = StateEffect.define<number | null>()

const changeAt = (state: EditorState, at: number | null) =>
  at === null ? undefined : outsideChanges(state).find((mark) => mark.from === at)

const reviewed = StateField.define<number | null>({
  create: () => null,
  update(at, tr) {
    for (const effect of tr.effects) if (effect.is(reviewChange)) return effect.value
    if (at === null) return at
    const now = tr.docChanged ? tr.changes.mapPos(at, 1) : at
    return changeAt(tr.state, now) ? now : null
  },
  provide: (field) => showTooltip.compute([field], (state) => {
    const at = state.field(field)
    return at === null ? null : { pos: at, above: false, create: (view) => ({ dom: card(view, at) }) }
  }),
})

/** What puts the lines from before in the place of a change. */
function backTo({ kind, from, to, above, before }: OutsideChange, state: EditorState): ChangeSpec {
  if (kind === "modified") return { from, to, insert: Text.of([...before]) }
  if (kind === "deleted") return above ? { from: 0, insert: Text.of([...before, ""]) } : { from, insert: Text.of(["", ...before]) }
  return from > 0 ? { from: from - 1, to } : { from, to: Math.min(to + 1, state.doc.length) }
}

/** The change whose card is open, or else one on the caret's line. */
function chosen(state: EditorState): OutsideChange | undefined {
  const open = changeAt(state, state.field(reviewed, false) ?? null)
  const line = state.doc.lineAt(state.selection.main.head)
  return open ?? outsideChanges(state).find((mark) => mark.from <= line.to && mark.to >= line.from)
}

export function putBackChange(view: EditorView): boolean {
  const { state } = view
  const change = chosen(state)
  if (!change || state.readOnly) return false
  const changes = state.changes(backTo(change, state))
  const others = outsideChanges(state).filter((mark) => mark !== change).flatMap((mark) => afterEdit(mark, changes, state.doc))
  view.dispatch({
    changes,
    effects: [setOutsideChanges.of(others), reviewChange.of(null), EditorView.announce.of(t("The text from before was put back."))],
    userEvent: "input.putback",
  })
  view.focus()
  return true
}

export function keepChange(view: EditorView): boolean {
  const change = chosen(view.state)
  if (!change) return false
  view.dispatch({
    effects: [
      setOutsideChanges.of(outsideChanges(view.state).filter((mark) => mark !== change)),
      reviewChange.of(null), EditorView.announce.of(t("The change was kept.")),
    ],
  })
  view.focus()
  return true
}

function button(label: string, press: () => void) {
  const made = document.createElement("button")
  made.type = "button"
  made.textContent = label
  // The text keeps the focus and its caret.
  made.addEventListener("mousedown", (event) => event.preventDefault())
  made.addEventListener("click", press)
  return made
}

const titles = { added: t("Added"), modified: t("Before this change"), deleted: t("Removed here") }

function card(view: EditorView, at: number): HTMLElement {
  const change = changeAt(view.state, at)
  const dom = document.createElement("div")
  dom.className = "cm-outside-review"
  if (!change) return dom
  dom.setAttribute("role", "group")
  dom.setAttribute("aria-label", t("Change made outside"))
  const title = document.createElement("p")
  title.textContent = titles[change.kind]
  dom.append(title)
  if (change.kind === "added") title.textContent = t("Added: there was nothing here before")
  else dom.append(textBefore(change, view.state))
  const actions = document.createElement("div")
  const back = button(change.kind === "added" ? t("Remove") : t("Put back"), () => putBackChange(view))
  back.disabled = view.state.readOnly
  actions.append(back, button(t("Keep change"), () => keepChange(view)))
  dom.append(actions)
  return dom
}

/** The lines from before, with what is no longer in them marked, where each
    stands for one there now. */
function textBefore({ kind, from, to, before }: OutsideChange, state: EditorState): HTMLElement {
  const text = document.createElement("pre")
  const now = kind === "modified" ? state.sliceDoc(from, to).split(state.lineBreak) : []
  before.forEach((line, index) => {
    if (index) text.append("\n")
    if (now.length !== before.length || now[index] === line) return text.append(line)
    const [start, end] = differing(line, now[index])
    const gone = document.createElement("del")
    gone.textContent = line.slice(start, end)
    text.append(line.slice(0, start), ...(start < end ? [gone] : []), line.slice(end))
  })
  return text
}

/** The stretch of a line that is not in the other, out to whole words. */
function differing(line: string, other: string): [number, number] {
  const shorter = Math.min(line.length, other.length)
  let start = 0
  let tail = 0
  while (start < shorter && line[start] === other[start]) start += 1
  while (tail < shorter - start && line[line.length - 1 - tail] === other[other.length - 1 - tail]) tail += 1
  let end = line.length - tail
  while (start > 0 && start < line.length && /\S/.test(line[start - 1])) start -= 1
  while (end > start && end < line.length && /\S/.test(line[end])) end += 1
  return [start, end]
}

const theme = EditorView.theme({
  ".cm-tooltip.cm-outside-review": {
    maxWidth: "min(36rem, 80vw)", padding: "0.6rem 0.75rem", border: "1px solid var(--border)",
    backgroundColor: "var(--popover)", color: "var(--popover-foreground)", fontFamily: "var(--font-sans)", fontSize: "0.8125rem",
  },
  ".cm-outside-review p": { margin: "0", color: "var(--muted-foreground)", fontSize: "0.75rem" },
  ".cm-outside-review pre": { margin: "0.35rem 0 0", maxHeight: "14rem", overflow: "auto", whiteSpace: "pre-wrap", overflowWrap: "anywhere", font: "inherit", lineHeight: "1.5" },
  ".cm-outside-review del": { backgroundColor: "color-mix(in oklab, var(--finder-red) 22%, transparent)", textDecoration: "line-through" },
  ".cm-outside-review div": { display: "flex", gap: "0.4rem", marginTop: "0.55rem" },
  ".cm-outside-review button": { padding: "0.2rem 0.6rem", border: "1px solid var(--border)", backgroundColor: "var(--background)", color: "var(--foreground)", cursor: "pointer" },
  ".cm-outside-review button:hover": { backgroundColor: "var(--accent)", color: "var(--accent-foreground)" },
  ".cm-outside-review button:disabled": { opacity: "0.5", cursor: "default" },
})

const close = (view: EditorView) => {
  if ((view.state.field(reviewed, false) ?? null) === null) return false
  view.dispatch({ effects: reviewChange.of(null) })
  return true
}

export const outsideReview = [
  reviewed,
  theme,
  // Before the Escape that leaves the editor.
  Prec.highest(keymap.of([{ key: "Escape", run: close }])),
  EditorView.domEventHandlers({ mousedown: (_event, view) => { close(view) } }),
]
