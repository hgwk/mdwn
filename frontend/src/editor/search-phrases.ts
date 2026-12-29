import { EditorState, type Extension } from "@codemirror/state"

/**
 * What CodeMirror says aloud as matches are gone to and replaced, in the words
 * the rest of the app uses. The panel itself is search-panel.ts, which has its
 * own.
 *
 * The keys are the strings @codemirror/search passes to phrase(), so a key that
 * stops matching leaves the default in place.
 */
export function searchPhrases(): Extension {
  return EditorState.phrases.of({
    "current match": "Current match",
    "replaced $ matches": "Replaced $ matches",
    "replaced match on line $": "Replaced the match on line $",
    "on line": "on line",
  })
}
