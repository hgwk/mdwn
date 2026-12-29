import { markdown } from "@codemirror/lang-markdown"
import { languages } from "@codemirror/language-data"

import { markdownSyntax } from "@/editor/markdown-syntax"

/** Markdown as the editor reads it. A fenced block names its language and is
    highlighted in it; each language loads the first time a block asks for it.

    One for every document rather than one each: what has been read of a
    document is only good for the language it was read as, and a tab coming back
    to the front would be read again from its start.

    CodeMirror's own paste-an-address-as-a-link wrote into a read-only document;
    pasteAddressAsLink does it instead. */
export const writtenMarkdown = markdown({
  extensions: markdownSyntax, pasteURLAsLink: false, addKeymap: false, codeLanguages: languages,
})
