import { Component, type ReactNode } from "react"

import { shortenPath } from "@/lib/display-name"
import { t } from "@/lib/i18n"

/**
 * The pane a document is drawn in, kept from taking the app with it.
 *
 * Measured in the running app on a 40 KB document holding 20,000 nested
 * emphasis markers: opening it threw RangeError: Maximum call stack size
 * exceeded inside the source editor's markdown parser, React found no boundary
 * above it and unmounted the whole tree, and #root was left with no children.
 * A blank window with the sidebar, the tabs and the footer all gone, and no way
 * back but quitting and reopening - for a file sitting in the reader's own
 * workspace, well under every size the app documents.
 *
 * The formatted preview has had a boundary of its own for a while. This is the
 * same idea for the pane beside it, and it is deliberately no wider than the
 * pane: everything the reader needs to carry on - the tree, the tab strip, the
 * footer - is outside it and keeps working, so the failure costs one document
 * rather than the session.
 */
export class EditorFailureBoundary extends Component<
  { label: string; children: ReactNode }, { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="status" className="grid min-h-0 flex-1 place-items-center px-6 text-center text-[11px] leading-5 text-muted-foreground [overflow-wrap:anywhere]">
        {t("“{name}” could not be shown. Nothing was written to it. Close its tab to carry on.", { name: shortenPath(this.props.label) })}
      </div>
    )
  }
}
