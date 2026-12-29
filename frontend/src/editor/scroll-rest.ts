import { type EditorView, ViewPlugin } from "@codemirror/view"

/**
 * Whether the text is flying past. What takes long to draw is put off until it
 * slows down: the frames it would have held up are the ones that show the
 * movement, and most of it is out of sight again before it could be seen.
 */

/** Faster than anyone reads on by: a pane of 800px in a quarter of a second. */
const pxPerMs = 3
/** As long as this without moving is still. Also what tells a scroll that goes
    on from a single jump, which lands where it is to be read. */
const stillMs = 120

export const scrollRest = ViewPlugin.define((view) => {
  const { scrollDOM } = view
  let top = scrollDOM.scrollTop, at = -Infinity
  let timer: ReturnType<typeof setTimeout> | undefined, frame = 0
  const waiting = new Set<() => boolean>()
  let on = false
  // Long work can keep the timer from its turn, so the clock is asked as well.
  const flick = { flying: () => on && performance.now() - at < stillMs, waiting }
  const rest = () => {
    on = false
    for (const run of waiting) {
      waiting.delete(run)
      // One a frame: all of them at once would be a frame as long as they are many.
      if (!run()) continue
      frame = requestAnimationFrame(rest)
      return
    }
  }
  const moved = () => {
    const now = performance.now(), since = now - at
    const px = Math.abs(scrollDOM.scrollTop - top)
    if (since < stillMs && px > pxPerMs * since) on = true
    top = scrollDOM.scrollTop
    at = now
    clearTimeout(timer)
    if (!on) return
    cancelAnimationFrame(frame)
    // Running out: what is drawn from here on has its room before it is read by.
    if (px < pxPerMs * since / 2) rest()
    else timer = setTimeout(rest, stillMs)
  }
  scrollDOM.addEventListener("scroll", moved, { passive: true })
  return {
    flick,
    destroy() {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      waiting.clear()
      scrollDOM.removeEventListener("scroll", moved)
    },
  }
})

export const isFlying = (view: EditorView) => view.plugin(scrollRest)?.flick.flying() ?? false

/** Runs it now, or when the text has slowed down. It answers whether there was
    still something to do. */
export function atRest(view: EditorView, run: () => boolean) {
  const flick = view.plugin(scrollRest)?.flick
  if (flick?.flying()) flick.waiting.add(run)
  else run()
}
