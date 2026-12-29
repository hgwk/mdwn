import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"

type Scroll = import("@/editor/drawing-scroll").DrawingScroll

/** Few documents hold a drawing made of "┌─┐", so what scrolls one is loaded
    when the first is on screen. */
const plugin = ViewPlugin.fromClass(class {
  private scroll: Scroll | null = null
  private asked = false
  private gone = false

  constructor(readonly view: EditorView) { queueMicrotask(() => this.look()) }

  look(update?: ViewUpdate) {
    if (update) this.scroll?.settle(update)
    if (this.asked || this.gone || !this.view.contentDOM.querySelector(".cm-md-drawing")) return
    this.asked = true
    void import("@/editor/drawing-scroll").then(({ DrawingScroll }) => {
      if (!this.gone) this.scroll = new DrawingScroll(this.view)
    }, () => { this.asked = false })
  }

  destroy() {
    this.gone = true
    this.scroll?.destroy()
  }
})

// After an update rather than in it, when the lines are drawn and can be measured.
const afterUpdates = EditorView.updateListener.of((update) => {
  if (update.docChanged || update.selectionSet || update.viewportChanged || update.geometryChanged) update.view.plugin(plugin)?.look(update)
})
export const drawingScroll = [plugin, afterUpdates]
