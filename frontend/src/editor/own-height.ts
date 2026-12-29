import { Decoration } from "@codemirror/view"

/**
 * The text of a line that is set smaller than the rest. CodeMirror takes the
 * first short line whose text stands in it by itself for what every line is as
 * high as, and guesses by it at all that is not on screen. When that was a line
 * of code, the length of the whole document changed each time one came into
 * view, and the page was laid out several times over in one frame. Text inside
 * a mark is passed over.
 */
export const ownHeight = Decoration.mark({ class: "cm-md-own-height" })
