import { Component, type ComponentProps, type ReactNode } from "react"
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
  // The affordance travels with the table rather than being patched onto the DOM
  // after the fact. A task item deliberately gets nothing: it used to be labelled
  // too, because the renderer of the day marked its state with an attribute only
  // a stylesheet could see, and it is a real disabled checkbox now that reports
  // its own state - labelling the item as well would say it twice. It used to be added by a pass that ran on the line after the
  // render was asked for, which needs that render to have already happened -
  // React refuses to flush from inside an effect, so on a content replacement
  // the pass read the previous document and a new table arrived with no tab stop
  // and no name. Rendered here there is no moment to be early for. A Markdown
  // table cannot carry a label of its own, so this one is never overwriting one.
  table: (props) => (
    <table
      tabIndex={0}
      aria-label="Markdown table. Use arrow keys to scroll horizontally."
      {...from(props)}
    >
      {kids(props)}
    </table>
  ),
  // No offsets on the parts of a table: the table is the block. With them on
  // every row and cell, closest() found the cell, and copying one data cell gave
  // "| 1 " - a fragment of a line, trailing space, no closing pipe - against
  // preview-copy's own rule that a selection is rounded out to a block and never
  // to "something the document does not say". Measured in the running app.
  thead: (props) => <thead>{kids(props)}</thead>,
  tbody: (props) => <tbody>{kids(props)}</tbody>,
  tr: (props) => <tr>{kids(props)}</tr>,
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
  th: (props) => <th style={props.style}>{kids(props)}</th>,
  td: (props) => <td style={props.style}>{kids(props)}</td>,
  // The href the document wrote, kept beside the one React renders. React
  // rewrites a javascript: URL into a fabricated one of its own - "javascript:
  // throw new Error('React has blocked a javascript: URL as a security
  // precaution.')" - and the preview's link handler reads the href off the DOM,
  // so a document containing [click me](javascript:...) told the reader that
  // React's internals were the link in their file. Measured in the running app.
  // Read from here instead, the handler says what the document says whatever the
  // framework does to the attribute it was handed.
  a: (props) => <a href={props.href} data-md-href={props.href} title={props.title}>{kids(props)}</a>,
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

/** A renderer that throws while React is drawing does not reach the caller's
 *  catch: React unmounts the tree and the error escapes to window.onerror, so the
 *  pane simply went blank. Measured in the running app on three thousand nested
 *  block quotes - "Uncaught RangeError: Maximum call stack size exceeded" and an
 *  empty pane with nothing said. The depth is absurd; the mechanism is not, and
 *  the caller already has the sentence to show for it.
 *
 *  Only the failure is reported. What replaces the drawing is the caller's to
 *  decide, so this renders nothing and lets it swap the whole pane.
 */
class ReportRenderFailure extends Component<
  { onFailed: () => void; children: ReactNode }, { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    this.props.onFailed()
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

/** Named by the scroller that holds it, not by itself: that is the focusable
    element a reader lands on, and it already says "Formatted Markdown preview".
    Both saying it meant moving into the preview announced it twice. */
function PreviewDocument({ source, onFailed }: { source: string; onFailed: () => void }) {
  return (
    <ReportRenderFailure onFailed={onFailed}>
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
    </ReportRenderFailure>
  )
}

export async function createMarkdownPreview(
  root: HTMLElement, initialSource: string, onFailed: () => void = () => {},
): Promise<MarkdownPreview> {
  let source = initialSource
  // Into a node of its own rather than the host. The host belongs to the app's
  // React tree and carries the click handler that keeps a link out of this
  // window; mounting a second root on it took the handler's delegation with it,
  // so a file:// link in a document was followed instead of refused.
  const mount = document.createElement("div")
  root.append(mount)
  let reactRoot: Root | null = createRoot(mount)
  // Scheduled, the way React renders everything else. This used to ask for the
  // render synchronously, because the caller patched the table affordance onto
  // the DOM on the line after and needed it to be there. React refused that from
  // inside an effect - "React cannot flush when React is already rendering",
  // printed on every content change - so the pass read the previous document and
  // the affordance is rendered with the table now instead. Nothing reads the DOM
  // straight after a draw any more, and asking for a flush React declines is
  // worse than not asking: it looks like a guarantee and is not one.
  const draw = (next: string) => reactRoot?.render(<PreviewDocument source={next} onFailed={onFailed} />)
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
