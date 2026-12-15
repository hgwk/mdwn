import { tags } from "@lezer/highlight"
import { HighlightStyle } from "@codemirror/language"
import { EditorView } from "@codemirror/view"

export const sourceTheme = EditorView.theme({
  "&": { height: "100%", background: "transparent" },
  /* Set in the document's own type, the one the formatted preview used: this is
     the only view of a document now, so it reads as the document rather than as
     its source. Code keeps the monospace face, below. */
  ".cm-scroller": { overflow: "auto", fontFamily: "var(--font-sans)" },
  ".cm-content": { maxWidth: "46rem", margin: "0 auto", padding: "72px 56px clamp(140px, 42vh, 520px)", fontSize: "1rem", lineHeight: "1.75", caretColor: "var(--foreground)" },
  ".cm-line": { padding: "0" },
  /* Live preview. Restrained on purpose: this is still the editor, so the type
     stays in the editor's own face and only weight and a step of size separate a
     heading from its body. */
  ".cm-md-heading": { fontWeight: "650", letterSpacing: "-0.02em" },
  ".cm-md-heading-1": { fontSize: "1.95rem", lineHeight: "1.25" },
  ".cm-md-heading-2": { fontSize: "1.45rem", lineHeight: "1.35" },
  ".cm-md-heading-3": { fontSize: "1.18rem", lineHeight: "1.45" },
  // The room above a heading that the preview gave it, on the line itself.
  ".cm-md-heading-line-1": { paddingTop: "1.4rem !important" },
  ".cm-md-heading-line-2": { paddingTop: "1.1rem !important" },
  ".cm-md-heading-line-3": { paddingTop: "0.8rem !important" },
  ".cm-md-footnote": { color: "var(--link)", fontSize: "0.75em", verticalAlign: "super", lineHeight: "0", cursor: "pointer" },
  ".cm-md-footnote-note": { color: "var(--muted-foreground)", cursor: "pointer" },
  ".cm-md-footnote-written": { color: "var(--link)" },
  // The parser reads "[^1]" as a link and the highlighter underlines it; a
  // footnote is not one.
  ".cm-md-footnote span, .cm-md-footnote-note span, .cm-md-footnote-written span": { textDecoration: "none" },
  // A highlighter's yellow, the Finder label's own, so it is not mistaken for
  // the grey of a selection.
  ".cm-md-html-mark": { backgroundColor: "color-mix(in oklch, var(--finder-yellow) 38%, transparent)", borderRadius: "2px" },
  ".cm-md-html-underline": { textDecoration: "underline", textUnderlineOffset: "3px" },
  ".cm-md-html-kbd": {
    fontFamily: "var(--font-mono)", fontSize: "0.85em", padding: "0.05em 0.35em",
    border: "1px solid var(--border)", borderBottomWidth: "2px", borderRadius: "4px",
  },
  ".cm-md-html-sup": { fontSize: "0.75em", verticalAlign: "super", lineHeight: "0" },
  ".cm-md-html-sub": { fontSize: "0.75em", verticalAlign: "sub", lineHeight: "0" },
  ".cm-md-tag": {
    color: "var(--link)", backgroundColor: "color-mix(in oklch, var(--link) 10%, transparent)",
    borderRadius: "999px", padding: "0.05em 0.45em", fontSize: "0.92em",
  },
  ".cm-md-math": { cursor: "text" },
  ".cm-md-diagram": { display: "flex", justifyContent: "center", margin: "0.6em 0", whiteSpace: "pre-wrap", fontFamily: "var(--font-mono)", fontSize: "0.85em", color: "var(--muted-foreground)" },
  ".cm-md-diagram svg": { maxWidth: "100%", height: "auto" },
  ".cm-md-diagram-error": { justifyContent: "flex-start", fontFamily: "var(--font-sans)", color: "var(--destructive)" },
  ".cm-md-math-display": { display: "block", textAlign: "center", margin: "0.4em 0" },
  ".cm-md-frontmatter": {
    fontFamily: "var(--font-mono)", fontSize: "0.85em", color: "var(--muted-foreground)",
    backgroundColor: "var(--muted)", paddingInline: "0.8em !important",
  },
  ".cm-md-strong": { fontWeight: "600" },
  ".cm-md-emphasis": { fontStyle: "italic" },
  ".cm-md-strikethrough": { textDecoration: "line-through", color: "var(--muted-foreground)" },
  ".cm-md-code": { backgroundColor: "var(--muted)", padding: "0.15em 0.35em", fontFamily: "var(--font-mono)", fontSize: "0.875em" },
  ".cm-md-link": { color: "var(--link)", textDecoration: "underline", textUnderlineOffset: "3px" },
  // Sized to the line's own text so a task does not jostle the lines around it,
  // and inked like the rest of the chrome: one stroke marks what is active.
  ".cm-md-task": {
    appearance: "none", boxSizing: "border-box", width: "0.8em", height: "0.8em", margin: "0 0.5em 0 0",
    verticalAlign: "-0.05em", border: "1px solid var(--muted-foreground)", borderRadius: "0", cursor: "pointer",
  },
  ".cm-md-task:checked": { borderColor: "var(--foreground)", backgroundColor: "var(--foreground)" },
  // A callout keeps the quote's shape, with the bar and its label in the
  // link's ink, or the destructive one for a warning.
  // Both classes, so it outranks the plain quote's muted ink whatever order
  // the rules come in.
  ".cm-md-quote.cm-md-callout": { borderInlineStartColor: "var(--link)", color: "var(--foreground)" },
  ".cm-md-quote.cm-md-callout-warning": { borderInlineStartColor: "var(--destructive)" },
  ".cm-md-callout-label": { fontWeight: "650", color: "var(--link)" },
  ".cm-md-callout-warning .cm-md-callout-label": { color: "var(--destructive)" },
  ".cm-md-quote": { borderInlineStart: "2px solid var(--border)", paddingInlineStart: "1em !important", color: "var(--muted-foreground)" },
  ".cm-md-codeblock": { backgroundColor: "var(--muted)", paddingInline: "1rem !important", fontFamily: "var(--font-mono)", fontSize: "0.875rem" },
  ".cm-md-rule": { display: "inline-block", width: "100%", verticalAlign: "middle", borderTop: "1px solid var(--border)" },
  ".cm-md-bullet": { color: "var(--muted-foreground)" },
  ".cm-md-picture": { display: "block" },
  ".cm-md-table-frame": { overflowX: "auto", margin: "0.4em 0", cursor: "text" },
  ".cm-md-table": { borderCollapse: "collapse", fontFamily: "var(--font-sans)", fontSize: "0.92em" },
  ".cm-md-table th, .cm-md-table td": { border: "1px solid var(--border)", padding: "0.3em 0.7em", verticalAlign: "top" },
  ".cm-md-table th": { fontWeight: "600", textAlign: "left", backgroundColor: "color-mix(in oklch, var(--foreground) 4%, transparent)" },
  ".cm-md-image": { display: "block", maxWidth: "100%", height: "auto", margin: "0.5em 0" },
  ".cm-md-image-missing": {
    display: "inline-block", padding: "0.4em 0.8em", border: "1px solid var(--border)",
    color: "var(--muted-foreground)", fontSize: "0.85em",
  },
  ".cm-gutters": { display: "none" },
  // In the margin, taking no room in the line, so a heading does not move when
  // it appears.
  ".cm-md-fold": {
    position: "absolute", marginLeft: "-1.3em", width: "1em", textAlign: "center",
    color: "var(--muted-foreground)", cursor: "pointer", opacity: "0", transform: "rotate(90deg)",
    transition: "opacity 120ms", userSelect: "none", fontWeight: "400",
  },
  // Drawn by the stylesheet, so the chevron is no character of the line's text.
  ".cm-md-fold::before": { content: '"›"' },
  ".cm-line:hover .cm-md-fold, .cm-md-fold-closed": { opacity: "1" },
  ".cm-md-fold-closed": { transform: "none" },
  ".cm-tooltip.cm-tooltip-autocomplete": {
    background: "var(--popover)", color: "var(--popover-foreground)", border: "1px solid var(--border)",
    fontFamily: "var(--font-sans)", fontSize: "0.85rem", padding: "2px",
  },
  ".cm-tooltip-autocomplete ul li[aria-selected]": { background: "var(--accent)", color: "var(--accent-foreground)" },
  ".cm-completionDetail": { marginLeft: "0.8em", color: "var(--muted-foreground)", fontStyle: "normal" },
  ".cm-foldPlaceholder": {
    background: "var(--muted)", border: "none", color: "var(--muted-foreground)", padding: "0 0.4em", margin: "0 0.3em",
  },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--foreground)", borderLeftWidth: "1.5px" },
  ".cm-activeLine": { backgroundColor: "color-mix(in oklch, var(--foreground) 3%, transparent)" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": { backgroundColor: "color-mix(in oklch, var(--foreground) 16%, transparent) !important" },
  /* No ring around the text. The editor takes focus as soon as a document opens
     and keeps it, so a 1px outline on the content drew a permanent 832x627 box
     around the column - read as a stray border rather than as focus. What says
     the editor has focus is the caret sitting in it. Both rules stay off:
     cm-focused suppresses CodeMirror's own default outline. */
  ".cm-content:focus-visible": { outline: "none" },
  "&.cm-focused": { outline: "none" },

  // The search panel shipped in CodeMirror's own defaults, which follow nothing:
  // in the dark theme it was a light grey strip with white, black-texted fields
  // at the foot of a near-black window, and matches were highlighted in yellow -
  // a chroma accent in an interface that keeps colour for failures. Same tokens
  // as everything above, and square like the rest of the app.
  ".cm-panels": { backgroundColor: "var(--sidebar)", color: "var(--foreground)", borderColor: "var(--border)" },
  ".cm-panels-bottom": { borderTop: "1px solid var(--border)" },
  ".cm-panel": { padding: "6px 8px", fontFamily: "var(--font-sans)", fontSize: "11px" },
  ".cm-panel.cm-search label": { display: "inline-flex", alignItems: "center", gap: "4px", marginInlineStart: "8px" },
  ".cm-textfield": {
    backgroundColor: "var(--background)", color: "var(--foreground)",
    border: "1px solid var(--border)", borderRadius: "0", padding: "3px 6px", fontSize: "11px",
  },
  ".cm-textfield:focus-visible": { outline: "1px solid color-mix(in oklch, var(--ring) 55%, transparent)", outlineOffset: "-1px" },
  ".cm-textfield::placeholder": { color: "var(--muted-foreground)" },
  ".cm-button": {
    backgroundColor: "transparent", backgroundImage: "none", color: "var(--foreground)",
    border: "1px solid var(--border)", borderRadius: "0", padding: "2px 8px", fontSize: "11px",
  },
  ".cm-button:hover": { backgroundColor: "color-mix(in oklch, var(--foreground) 6%, transparent)" },
  ".cm-panel.cm-search [name=close]": { color: "var(--muted-foreground)", fontSize: "14px", padding: "0 6px" },
  ".cm-searchMatch": { backgroundColor: "color-mix(in oklch, var(--foreground) 14%, transparent)", outline: "none" },
  ".cm-searchMatch-selected": { backgroundColor: "color-mix(in oklch, var(--foreground) 28%, transparent)" },
})

/** CodeMirror's stock palette is full of blues and purples. The workspace is
    monotone, so Markdown punctuation recedes and only links carry weight. */
export const inkHighlightStyle = HighlightStyle.define([
  { tag: tags.processingInstruction, color: "color-mix(in oklch, var(--muted-foreground) 72%, transparent)" },
  { tag: tags.contentSeparator, color: "var(--muted-foreground)" },
  { tag: tags.meta, color: "var(--muted-foreground)" },
  { tag: tags.url, color: "var(--muted-foreground)" },
  { tag: tags.link, color: "var(--foreground)", textDecoration: "underline", textUnderlineOffset: "3px" },
  { tag: tags.heading, fontWeight: "650" },
  { tag: tags.strong, fontWeight: "650" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  // Code inside a fenced block, in the same restrained ink: structure by
  // weight, literals in the link's hue, comments stepped back.
  { tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword, tags.moduleKeyword, tags.operatorKeyword], fontWeight: "600" },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], color: "color-mix(in oklch, var(--link) 70%, var(--muted-foreground))" },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: "var(--link)" },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: "var(--muted-foreground)", fontStyle: "italic" },
  { tag: [tags.typeName, tags.className, tags.tagName, tags.attributeName, tags.propertyName], color: "color-mix(in oklch, var(--foreground) 78%, var(--muted-foreground))" },
])
