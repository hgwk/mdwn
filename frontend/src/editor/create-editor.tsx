import type { ComponentProps, ReactNode } from "react"
import { flushSync } from "react-dom"
import { createRoot, type Root } from "react-dom/client"
import rehypeSlug from "rehype-slug"
import remarkGfm from "remark-gfm"
import { Streamdown } from "streamdown"

import { PREVIEW_BLOCKS_CLASS, PREVIEW_DOCUMENT_CLASS } from "@/editor/preview-markup"
import { SOURCE_END, SOURCE_START } from "@/lib/preview-copy"

/**
 * A rendered Markdown view. `source` is deliberately kept outside the renderer:
 * MDWN's file buffer is the literal text on disk, and nothing here is allowed to
 * become that.
 */

export interface MarkdownPreview {
  readonly source: string
  update: (source: string) => void
  destroy: () => Promise<void>
}

/**
 * Raw HTML is shown, not run.
 *
 * A Markdown file on disk is not a licence to execute, and this is the one
 * behaviour that would be quiet if it broke: a document renders, nothing looks
 * wrong, and the file's HTML is suddenly live. Left to itself the renderer makes
 * <b>bold</b> actually bold and removes <script>x</script> without a trace -
 * content gone with nothing to show the reader it was ever there. Turning the
 * html nodes into text before anything downstream parses them keeps the tags
 * visible as the characters they are, which is what tells a reader what is in
 * their file.
 */
function htmlAsText() {
  return (tree: unknown) => {
    const walk = (node: { type?: string; children?: unknown[] }) => {
      if (node.type === "html") node.type = "text"
      if (Array.isArray(node.children)) for (const child of node.children) walk(child as typeof node)
    }
    walk(tree as { children?: unknown[] })
  }
}

/** Passing any remark plugin replaces the renderer's own list, so GFM comes back
    explicitly: measured with an empty list, tables and task items disappeared. */
const remarkPlugins = [remarkGfm, htmlAsText]

/** Headings carry an id so a link to a fragment in the same document has
    something to find. The renderer does not add them. */
const rehypePlugins = [rehypeSlug]

/**
 * The chat chrome, turned off.
 *
 * This renderer is built for streaming a model's answer into a conversation: it
 * splits incomplete Markdown into blocks as it arrives, hangs copy, download and
 * fullscreen controls off tables and code, and clips code at 400px and tables at
 * 300px so a long answer cannot run away with the page. A document on disk is
 * complete, and clipping it would hide the reader's own writing.
 */
const quiet = {
  mode: "static",
  parseIncompleteMarkdown: false,
  controls: false,
  codeBlockMaxHeight: 0,
  tableMaxHeight: 0,
} as const

/**
 * Plain elements, no classes.
 *
 * The renderer styles itself with its own Tailwind scale - text-3xl headings,
 * padded table cells, rounded borders - and MDWN has its own ink, so every
 * element is handed back as itself and the stylesheet does the drawing. Emphasis
 * is the one that matters beyond looks: left alone, **bold** comes out as a span
 * with a font-weight class, so a screen reader is never told it is emphasised.
 */
type Renderers = ComponentProps<typeof Streamdown>["components"]

/** Every renderer takes the same shape from the library - a bag of unknown props
    - so the children are read out of it rather than destructured against a type
    it does not have. */
const kids = (props: { children?: ReactNode }) => props.children

/** Where in the document this block came from. Copying reads these to hand back
    Markdown rather than the rendering - see lib/preview-copy. */
function from(props: { node?: { position?: { start?: { offset?: number }; end?: { offset?: number } } } }) {
  const at = props.node?.position
  if (at?.start?.offset === undefined || at.end?.offset === undefined) return undefined
  return { [SOURCE_START]: at.start.offset, [SOURCE_END]: at.end.offset }
}

const plain: Renderers = {
  strong: (props) => <strong>{kids(props)}</strong>,
  em: (props) => <em>{kids(props)}</em>,
  p: (props) => <p {...from(props)}>{kids(props)}</p>,
  ul: (props) => <ul {...from(props)}>{kids(props)}</ul>,
  ol: (props) => <ol start={props.start} {...from(props)}>{kids(props)}</ol>,
  li: (props) => <li {...from(props)}>{kids(props)}</li>,
  blockquote: (props) => <blockquote {...from(props)}>{kids(props)}</blockquote>,
  table: (props) => <table {...from(props)}>{kids(props)}</table>,
  thead: (props) => <thead {...from(props)}>{kids(props)}</thead>,
  tbody: (props) => <tbody {...from(props)}>{kids(props)}</tbody>,
  tr: (props) => <tr {...from(props)}>{kids(props)}</tr>,
  hr: () => <hr />,
  // The id is rehype-slug's, and a fragment link in the same document looks for it.
  h1: (props) => <h1 id={props.id} {...from(props)}>{kids(props)}</h1>,
  h2: (props) => <h2 id={props.id} {...from(props)}>{kids(props)}</h2>,
  h3: (props) => <h3 id={props.id} {...from(props)}>{kids(props)}</h3>,
  h4: (props) => <h4 id={props.id} {...from(props)}>{kids(props)}</h4>,
  h5: (props) => <h5 id={props.id} {...from(props)}>{kids(props)}</h5>,
  h6: (props) => <h6 id={props.id} {...from(props)}>{kids(props)}</h6>,
  // The alignment a table declared is the reader's, so the inline style stays
  // while the padding and type scale the library brings do not.
  th: (props) => <th style={props.style} {...from(props)}>{kids(props)}</th>,
  td: (props) => <td style={props.style} {...from(props)}>{kids(props)}</td>,
  a: (props) => <a href={props.href} title={props.title}>{kids(props)}</a>,
  img: (props) => <img src={props.src} alt={props.alt ?? ""} title={props.title} />,
  // The library draws a fenced block as a panel with a header bar naming the
  // language and a line number down every line - a chat affordance. A fence in a
  // document is the writer's own text, so it is a pre and a code and nothing else,
  // with the language kept in an attribute for the stylesheet.
  pre: (props) => <pre {...from(props)}>{kids(props)}</pre>,
  // The language stays where every other Markdown renderer puts it - a
  // language-xxx class on the code element - rather than in the attribute the
  // previous renderer invented for it.
  code: (props) => <code className={languageClass(props.className)}>{kids(props)}</code>,
}

function languageClass(className?: string): string | undefined {
  const named = /language-[\w-]+/.exec(className ?? "")
  return named?.[0]
}

/** Named by the scroller that holds it, not by itself: that is the focusable
    element a reader lands on, and it already says "Formatted Markdown preview".
    Both saying it meant moving into the preview announced it twice. */
function PreviewDocument({ source }: { source: string }) {
  return (
    <div
      className={PREVIEW_DOCUMENT_CLASS}
      role="document"
      aria-readonly="true"
      contentEditable={false}
    >
      <Streamdown className={PREVIEW_BLOCKS_CLASS} {...quiet} components={plain} remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins}>
        {source}
      </Streamdown>
    </div>
  )
}

export async function createMarkdownPreview(root: HTMLElement, initialSource: string): Promise<MarkdownPreview> {
  let source = initialSource
  // Into a node of its own rather than the host. The host belongs to the app's
  // React tree and carries the click handler that keeps a link out of this
  // window; mounting a second root on it took the handler's delegation with it,
  // so a file:// link in a document was followed instead of refused.
  const mount = document.createElement("div")
  root.append(mount)
  let reactRoot: Root | null = createRoot(mount)
  // Rendered now, not scheduled. The caller annotates the preview for assistive
  // technology on the line after it asks for content, reading the DOM as it
  // stands: left to React's own timing that pass would describe the document
  // before the change, every time, and nothing would look wrong.
  const draw = (next: string) => flushSync(() => reactRoot?.render(<PreviewDocument source={next} />))
  draw(source)
  await new Promise<void>((resolve) => { setTimeout(resolve, 0) })

  return {
    get source() {
      return source
    },
    update(nextSource) {
      if (nextSource === source || !reactRoot) return
      source = nextSource
      draw(source)
    },
    destroy: async () => {
      const current = reactRoot
      reactRoot = null
      // Unmounting synchronously from inside a React lifecycle throws, and the
      // caller destroys from an effect cleanup, so this waits a turn first.
      await new Promise<void>((resolve) => { setTimeout(resolve, 0) })
      current?.unmount()
      mount.remove()
    },
  }
}
