import { defaultValueCtx, Editor, editorViewCtx, editorViewOptionsCtx, rootAttrsCtx, rootCtx } from "@milkdown/kit/core"
import { commonmark } from "@milkdown/kit/preset/commonmark"
import { gfm } from "@milkdown/kit/preset/gfm"
import { replaceAll } from "@milkdown/kit/utils"

/**
 * A rendered Markdown view. `source` is deliberately kept outside Milkdown's
 * document model: its serializer normalizes valid Markdown (list markers,
 * hard breaks, spacing), so it must never become MDWN's file buffer.
 */
export interface MarkdownPreview {
  readonly source: string
  update: (source: string) => void
  destroy: () => Promise<void>
}

export async function createMarkdownPreview(root: HTMLElement, initialSource: string): Promise<MarkdownPreview> {
  let source = initialSource
  const editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root)
      ctx.set(rootAttrsCtx, { "aria-label": "Formatted Markdown preview" })
      ctx.set(defaultValueCtx, initialSource)
      ctx.set(editorViewOptionsCtx, {
        editable: () => false,
        attributes: {
          "aria-readonly": "true",
          role: "document",
        },
      })
    })
    .use(commonmark)
    .use(gfm)
    .create()

  editor.action((ctx) => {
    const view = ctx.get(editorViewCtx)
    view.dom.setAttribute("role", "document")
    view.dom.setAttribute("aria-readonly", "true")
  })

  return {
    get source() {
      return source
    },
    update(nextSource) {
      if (nextSource === source) return
      source = nextSource
      editor.action(replaceAll(nextSource))
    },
    destroy: async () => {
      await editor.destroy()
    },
  }
}
