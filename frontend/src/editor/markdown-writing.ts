import { defaultKeymap, historyKeymap, indentWithTab } from "@codemirror/commands"
import { markdown } from "@codemirror/lang-markdown"
import { syntaxHighlighting } from "@codemirror/language"
import { searchKeymap } from "@codemirror/search"
import { EditorState, type Extension } from "@codemirror/state"
import { EditorView, highlightSpecialChars, keymap } from "@codemirror/view"
import { GFM } from "@lezer/markdown"

import { arrivingTextKeepsTheFilesLineBreaks } from "@/editor/file-line-breaks"
import { formattingKeymap } from "@/editor/formatting"
import { followLinks } from "@/editor/link-click"
import { livePreview } from "@/editor/live-preview"
import { liveTables } from "@/editor/live-preview-tables"
import { pasteAddressAsLink } from "@/editor/paste-link"
import { searchPhrases } from "@/editor/search-phrases"
import { inkHighlightStyle, sourceTheme } from "@/editor/source-theme"
import { wrapSelection } from "@/editor/wrap-selection"
import { leaveEditor } from "@/lib/editor-escape"

/** The parts of the Markdown editor that stay as they are for as long as it
    lives. What changes - the history, the line separator, whether it can be
    typed into - is held in compartments by the component that builds it. */
export function markdownWriting(
  /** Told about a link the app will not follow; read when the link is pressed. */
  linkRefused: () => ((message: string) => void) | undefined = () => undefined,
): Extension[] {
  return [
    // CodeMirror's own paste-an-address-as-a-link wrote into a read-only
    // document; pasteAddressAsLink below does it instead.
    markdown({ extensions: [GFM], pasteURLAsLink: false }),
    // Markdown drawn as what it means, in the surface that still holds the
    // text: every byte stays as typed, and the caret's own line always
    // shows its syntax so what is being written can be read.
    livePreview(),
    liveTables(),
    followLinks(linkRefused),
    syntaxHighlighting(inkHighlightStyle),
    // leaveEditor is last, so the search panel still takes Escape while it
    // is open: closeSearchPanel declines when there is no panel, and the
    // next binding runs.
    keymap.of([...formattingKeymap, ...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab, { key: "Escape", run: leaveEditor }]),
    // A file written on two platforms holds both endings: the dominant one
    // is the separator and the other stays a character inside a line, which
    // keeps the bytes the reader's. The browser draws that newline as an
    // ordinary space, so it was a byte nobody could see in a document whose
    // promise is that every byte stays as typed - and selecting across it
    // dropped it. Zero-width spaces and a stray BOM come out of hiding with
    // it, which a Markdown writer wants to see for the same reason.
    highlightSpecialChars(),
    searchPhrases(),
    EditorState.tabSize.of(2),
    EditorView.lineWrapping,
    pasteAddressAsLink,
    wrapSelection,
    arrivingTextKeepsTheFilesLineBreaks,
    sourceTheme,
  ]
}
