/**
 * What the formatted preview puts in the page, for the places that have to find
 * it again.
 *
 * Apart from the factory, so that a test mocking the factory - which several do,
 * to drive the states around it - does not blank the names as well. Two facts
 * that other files depend on cannot live inside the thing they are most likely
 * to be mocked out of.
 */

/**
 * The blocks of a rendered document, in the order they are read.
 *
 * The position memory keeps the reader's place as the index of the block that was
 * at the top of the pane, so it has to be able to find them. It used to look for
 * a class the previous renderer happened to put on its container; when the
 * renderer changed, the selector matched nothing and every document silently
 * opened at the top. It is declared here, beside the element that produces it, so
 * the two cannot drift apart again.
 */
export const PREVIEW_BLOCKS_CLASS = "mdwn-preview-blocks"
export const PREVIEW_BLOCK_SELECTOR = `.${PREVIEW_BLOCKS_CLASS} > *`

/**
 * The scrolling pane the preview is built into.
 *
 * Declared here with the rest of what the preview produces, because two other
 * places look for it: the stylesheet draws the document inside it, and a link to
 * a fragment scrolls it. It was called "milkdown-editor" after the renderer that
 * used to build the document - a name that outlived the library by a whole swap,
 * and would have taken the fragment scrolling with it if anyone had believed it.
 */
export const PREVIEW_PANE_CLASS = "mdwn-preview-pane"

/** The rendered document inside that pane. Read by the stylesheet, and by
    select-all, which takes this rather than the window. */
export const PREVIEW_DOCUMENT_CLASS = "mdwn-preview"
