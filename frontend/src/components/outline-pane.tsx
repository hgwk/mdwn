import { type KeyboardEvent, useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"

import { outlineWidth } from "@/hooks/use-outline-open"
import { useOutline } from "@/hooks/use-outline"
import { frontEditor } from "@/lib/front-editor"
import { requestRevealLine } from "@/lib/reveal-line"
import { cn } from "@/lib/utils"
import { readZoom } from "@/lib/zoom"
import { t } from "@/lib/i18n"

const ROW_PX = 24
/** Rows drawn past each end of what is in view, for the next flick to land on. */
const SPARE_ROWS = 12

/** The document's headings beside it, the one being read marked, to see where
    in a long text one is and to go elsewhere in it. The same headings as Go to
    Heading. Rendered with a key per document.

    Only the rows in view are drawn, and the one Tab stops at: six thousand of
    them made every keystroke in the text take 85ms. */
export function OutlinePane({ content }: { content: string }) {
  const { headings, current, lineOf } = useOutline(content)
  const [focused, setFocused] = useState<number | null>(null)
  const [firstInView, setFirstInView] = useState(0)
  const tree = useRef<HTMLDivElement>(null)

  const bringIntoView = (index: number) => {
    const list = tree.current
    if (!list || index < 0) return
    const top = index * ROW_PX
    if (top < list.scrollTop) list.scrollTop = top
    else if (top + ROW_PX > list.scrollTop + list.clientHeight) list.scrollTop = top + ROW_PX - list.clientHeight
  }
  useEffect(() => bringIntoView(current), [current, headings])

  const go = (index: number) => {
    const line = lineOf(index)
    if (line) requestRevealLine(line)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const at = indexOf(event.target)
    if (at === null) return
    if (event.key === "Enter" || event.key === " ") go(at)
    else if (event.key === "Escape") frontEditor()?.focus()
    else {
      const last = headings.length - 1
      const to = { ArrowDown: Math.min(at + 1, last), ArrowUp: Math.max(at - 1, 0), Home: 0, End: last }[event.key]
      if (to === undefined) return
      flushSync(() => setFocused(to))
      bringIntoView(to)
      tree.current?.querySelector<HTMLElement>(`[data-heading="${to}"]`)?.focus({ preventScroll: true })
    }
    event.preventDefault()
  }

  const stop = Math.min(focused ?? Math.max(current, 0), headings.length - 1)
  const from = Math.max(0, firstInView - SPARE_ROWS)
  const to = Math.min(headings.length, firstInView + Math.ceil(window.innerHeight / readZoom() / ROW_PX) + SPARE_ROWS)
  const drawn = Array.from({ length: Math.max(0, to - from) }, (_, index) => from + index)
  if (stop >= 0 && stop < from) drawn.unshift(stop)
  if (stop >= to) drawn.push(stop)
  return (
    <aside
      aria-label={t("Outline")}
      style={{ width: outlineWidth }}
      className="mdwn-outline flex shrink-0 flex-col border-s bg-sidebar font-sans text-sidebar-foreground"
    >
      <h2 className="border-b px-3 py-2 text-xs font-medium">{t("Outline")}</h2>
      {headings.length === 0 && <p className="px-3 py-3 text-[11px] leading-5 text-muted-foreground">{t("This document has no headings.")}</p>}
      <div
        ref={tree}
        role="tree"
        aria-label={t("Outline")}
        hidden={headings.length === 0}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
        onScroll={(event) => setFirstInView(Math.floor(event.currentTarget.scrollTop / ROW_PX))}
        onClick={(event) => { const index = indexOf(event.target); if (index !== null) go(index) }}
        onKeyDown={onKeyDown}
        onFocus={(event) => setFocused(indexOf(event.target))}
        onBlur={() => setFocused(null)}
      >
        <div role="presentation" className="relative" style={{ height: headings.length * ROW_PX }}>
          {drawn.map((index) => {
            const { text, level } = headings[index]
            return (
              <div
                key={index}
                role="treeitem"
                aria-level={level}
                aria-setsize={headings.length}
                aria-posinset={index + 1}
                aria-current={index === current ? "location" : undefined}
                tabIndex={index === stop ? 0 : -1}
                data-heading={index}
                title={text}
                style={{ top: index * ROW_PX, height: ROW_PX, paddingInlineStart: 12 + (level - 1) * 10 }}
                className={cn(
                  "absolute inset-x-0 cursor-default truncate pe-2 text-xs leading-6 outline-none hover:bg-sidebar-accent focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-sidebar-ring",
                  !text && "text-muted-foreground",
                  index === current && "bg-sidebar-accent text-sidebar-accent-foreground shadow-[inset_2px_0_0_var(--spine)]",
                )}
              >
                {text || t("(empty heading)")}
              </div>
            )
          })}
        </div>
      </div>
    </aside>
  )
}

function indexOf(target: EventTarget): number | null {
  const row = target instanceof Element ? target.closest<HTMLElement>("[data-heading]") : null
  return row ? Number(row.dataset.heading) : null
}
