import { EditorState, type Extension } from "@codemirror/state"

/**
 * The find panel is CodeMirror's, and it ships its own words: next, previous,
 * all, regexp, by word. They are the only lowercase jargon in an app that
 * writes sentences, and "all" is what a screen reader reads out on its own -
 * all of what is never said. These are the same controls doing the same thing,
 * named the way the rest of the app names things.
 *
 * The keys are the strings @codemirror/search passes to phrase(), so a key that
 * stops matching leaves the default in place rather than breaking the panel.
 */
export function searchPhrases(): Extension {
  return EditorState.phrases.of({
    next: "Next",
    previous: "Previous",
    all: "Select all matches",
    "match case": "Match case",
    regexp: "Regular expression",
    "by word": "Whole words only",
    replace: "Replace",
    "replace all": "Replace all",
    close: "Close find",
    "current match": "Current match",
    "replaced $ matches": "Replaced $ matches",
    "replaced match on line $": "Replaced the match on line $",
    "on line": "on line",
  })
}
