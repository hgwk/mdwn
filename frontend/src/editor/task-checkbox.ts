import { type EditorState, type Range } from "@codemirror/state"
import { Decoration, type EditorView, WidgetType } from "@codemirror/view"
import type { SyntaxNodeRef } from "@lezer/common"
import { t } from "@/lib/i18n"

/**
 * A task's "[ ]" drawn as a checkbox that can be pressed, as Obsidian draws it.
 *
 * The widget only stands over the text. Pressing it is an ordinary edit of the
 * one character inside the box - " " to "x" or back - so the file says exactly
 * what the reader would have typed. Where the box is, is read from the document
 * at the moment of the press rather than kept in the widget, because edits above
 * it move it and a widget that is still equal to the last one is not redrawn.
 */
class TaskCheckbox extends WidgetType {
  constructor(readonly checked: boolean) {
    super()
  }

  eq(other: TaskCheckbox) {
    return other.checked === this.checked
  }

  toDOM(view: EditorView) {
    const box = document.createElement("input")
    box.type = "checkbox"
    box.checked = this.checked
    box.tabIndex = -1
    box.className = "cm-md-task"
    box.setAttribute("aria-label", this.checked ? t("Done task") : t("Open task"))
    // On the press, not the click: the press would otherwise put the caret on
    // this line, which reveals its syntax and takes the box away under the
    // pointer before the click arrives.
    box.addEventListener("mousedown", (event) => {
      // A right-click, or Control-click on a Mac, is asking for a menu.
      if (event.button !== 0 || event.ctrlKey) return
      event.preventDefault()
      toggleBoxAt(view, view.posAtDOM(box))
    })
    return box
  }

  ignoreEvent() {
    return true
  }
}

const checkboxes = {
  open: Decoration.replace({ widget: new TaskCheckbox(false) }),
  done: Decoration.replace({ widget: new TaskCheckbox(true) }),
}

/** The box at or after pos on its line, flipped. */
function toggleBoxAt(view: EditorView, pos: number) {
  if (view.state.readOnly) return
  const line = view.state.doc.lineAt(pos)
  const box = /\[([ xX])\]/.exec(line.text.slice(pos - line.from))
  if (!box) return
  const at = pos + box.index + 1
  view.dispatch({
    changes: { from: at, to: at + 1, insert: box[1] === " " ? "x" : " " },
    userEvent: "input.toggle",
  })
}

/** The checkbox for a TaskMarker node, or nothing for any other node. A bullet
    goes with the box, which takes its place; a number stays, because it says
    where the step comes. */
export function taskCheckbox(state: EditorState, node: SyntaxNodeRef): Range<Decoration> | null {
  if (node.name !== "TaskMarker") return null
  const checked = /x/i.test(state.sliceDoc(node.from, node.to))
  const decoration = checked ? checkboxes.done : checkboxes.open
  const mark = node.node.parent?.parent?.firstChild
  const bullet = mark?.name === "ListMark" && /^[-*+]$/.test(state.sliceDoc(mark.from, mark.to))
  return decoration.range(bullet ? mark.from : node.from, node.to)
}
