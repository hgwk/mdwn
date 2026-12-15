import { defaultKeymap, historyKeymap, indentWithTab } from "@codemirror/commands"
import { markdown } from "@codemirror/lang-markdown"
import { languages } from "@codemirror/language-data"
import { syntaxHighlighting } from "@codemirror/language"
import { searchKeymap } from "@codemirror/search"
import { EditorState, type Extension } from "@codemirror/state"
import { EditorView, highlightSpecialChars, keymap } from "@codemirror/view"
import { GFM } from "@lezer/markdown"

import { arrivingTextKeepsTheFilesLineBreaks } from "@/editor/file-line-breaks"
import { formattingKeymap } from "@/editor/formatting"
import { formattedCopy } from "@/editor/copy-formatted"
import { dropDocumentLink } from "@/editor/drop-document-link"
import { liveFootnotes } from "@/editor/footnotes"
import { liveInlineHtml } from "@/editor/inline-html"
import { liveTags } from "@/editor/tags"
import { spellcheck } from "@/editor/spellcheck"
import { liveMath } from "@/editor/math"
import { liveMathBlocks } from "@/editor/math-blocks"
import { liveDiagrams } from "@/editor/mermaid-blocks"
import { followLinks } from "@/editor/link-click"
import { headingFolding } from "@/editor/heading-fold"
import { linkCompletion } from "@/editor/link-completion"
import { livePreview } from "@/editor/live-preview"
import { multipleCarets } from "@/editor/multiple-carets"
import { liveTables } from "@/editor/live-preview-tables"
import { indentListItem, outdentListItem } from "@/editor/list-indent"
import { nextTableCell, previousTableCell } from "@/editor/table-cells"
import { listHangingIndent } from "@/editor/list-hanging-indent"
import { pasteAddressAsLink } from "@/editor/paste-link"
import { pasteImages } from "@/editor/paste-image"
import { pasteFormattedText } from "@/editor/paste-html"
import { searchPhrases } from "@/editor/search-phrases"
import { inkHighlightStyle, sourceTheme } from "@/editor/source-theme"
import { wrapSelection } from "@/editor/wrap-selection"
import { leaveEditor } from "@/lib/editor-escape"
import type { WorkspaceEntry } from "@/types"

/** The parts of the Markdown editor that stay as they are for as long as it
    lives. What changes - the history, the line separator, whether it can be
    typed into - is held in compartments by the component that builds it. */
export function markdownWriting(
  /** Told about a link the app will not follow, or a picture it could not
      save; read when that happens. */
  linkRefused: () => ((message: string) => void) | undefined = () => undefined,
  /** The workspace's documents, offered when a link's target is typed. */
  documents: () => readonly WorkspaceEntry[] = () => [],
): Extension[] {
  return [
    // A fenced block names its language and is highlighted in it; each
    // language loads the first time a block asks for it.
    // CodeMirror's own paste-an-address-as-a-link wrote into a read-only
    // document; pasteAddressAsLink below does it instead.
    markdown({ extensions: [GFM], pasteURLAsLink: false, codeLanguages: languages }),
    // Markdown drawn as what it means, in the surface that still holds the
    // text: every byte stays as typed, and the caret's own line always
    // shows its syntax so what is being written can be read.
    livePreview(),
    liveTables(),
    listHangingIndent,
    headingFolding,
    linkCompletion(documents),
    followLinks(linkRefused),
    liveFootnotes,
    liveInlineHtml,
    liveTags,
    liveMath,
    liveMathBlocks,
    liveDiagrams,
    syntaxHighlighting(inkHighlightStyle),
    // leaveEditor is last, so the search panel still takes Escape while it
    // is open: closeSearchPanel declines when there is no panel, and the
    // next binding runs.
    keymap.of([{ key: "Tab", run: nextTableCell, shift: previousTableCell }, { key: "Tab", run: indentListItem, shift: outdentListItem }, ...formattingKeymap, ...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab, { key: "Escape", run: leaveEditor }]),
    // A file written on two platforms holds both endings: the dominant one
    // is the separator and the other stays a character inside a line, which
    // keeps the bytes the reader's. The browser draws that newline as an
    // ordinary space, so it was a byte nobody could see in a document whose
    // promise is that every byte stays as typed - and selecting across it
    // dropped it. Zero-width spaces and a stray BOM come out of hiding with
    // it, which a Markdown writer wants to see for the same reason.
    highlightSpecialChars(),
    spellcheck,
    multipleCarets,
    searchPhrases(),
    EditorState.tabSize.of(2),
    EditorView.lineWrapping,
    pasteAddressAsLink,
    pasteImages(linkRefused),
    // After pictures: an image copied from a page carries markup for it too.
    pasteFormattedText(),
    formattedCopy,
    dropDocumentLink,
    wrapSelection,
    arrivingTextKeepsTheFilesLineBreaks,
    sourceTheme,
  ]
}
