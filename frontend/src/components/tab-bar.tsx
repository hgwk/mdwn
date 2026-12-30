import { X } from "lucide-react"
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react"

import { ChangedMark } from "@/components/changed-mark"
import { TabMenu } from "@/components/tab-menu"
import { useTabDrag } from "@/hooks/use-tab-drag"
import { useChangedDocuments } from "@/lib/changed-documents"
import { cn } from "@/lib/utils"
import { tabLabels } from "@/lib/document-labels"
import type { DocumentSession } from "@/types"
import { t } from "@/lib/i18n"

export const DOCUMENT_PANEL_ID = "document-editor-panel"

export function documentTabId(path: string) {
  return `document-tab-${encodeURIComponent(path)}`
}

interface TabBarProps {
  documents: DocumentSession[]
  activePath: string | null
  onActivate: (path: string) => void
  onClose: (...paths: string[]) => void | Promise<unknown>
  /** Puts a tab in the gap before the one at `slot`, or at the end. */
  onMove: (path: string, slot: number) => void
}


export function TabBar({ documents, activePath, onActivate, onClose, onMove }: TabBarProps) {
  const activeTab = useRef<HTMLButtonElement>(null)
  const labels = tabLabels(documents)
  const changed = useChangedDocuments().documents
  const tabs = useRef(new Map<string, HTMLButtonElement>())

  // The strip scrolls once a handful of documents are open, and opening one
  // from the tree does not move it, so the tab you are editing can sit off
  // screen with no way to reach it in a window that has no scrollbar. A tab
  // that was just appended has no geometry yet, so wait for layout before
  // asking the browser to reveal it.
  // Arrow keys moved the selection but the keyboard only got one step: opening
  // the next document remounts the editor, which focuses itself on mount, so
  // focus left the tablist and every press after the first went to the editor.
  // Taking focus back in the same frame as the scroll puts it after that mount.
  // Only a keyboard move does this - opening a document from the tree should
  // leave the reader in the editor, which is why it asked for the document.
  const restoreFocus = useRef(false)

  // Where a tab was when the keyboard closed it. Closing removes the element the
  // focus was on, and the browser drops it to the body: measured in the running
  // app, two tabs were left and neither had it, so a reader closing several in a
  // row tabbed in from the top of the window between each one. The tree answers
  // this for a row that goes while it has the focus, and the tab that takes the
  // closed one's place is the same answer here.
  const closedIndex = useRef<number | null>(null)

  // A selection can also change without a key press - duplicating a document
  // opens the copy - and focus stayed on the tab it was on, which no longer
  // carries the tab stop. Tab left the strip, and an arrow stepped from a tab the
  // reader was no longer looking at, switching the document away from the one
  // they had just made. Followed only when focus is already on one of these tabs,
  // so opening from the tree still leaves the reader in the editor.
  const focusIsOnAnotherTab = () => {
    const focused = window.document.activeElement
    if (!(focused instanceof HTMLButtonElement) || focused === activeTab.current) return false
    return [...tabs.current.values()].includes(focused)
  }

  useEffect(() => {
    const follow = focusIsOnAnotherTab()
    // Read before the frame, because by then the focus may have been given to
    // whatever the closed document's editor was replaced by.
    const orphaned = closedIndex.current
    closedIndex.current = null
    const droppedToBody = window.document.activeElement === window.document.body
    const frame = requestAnimationFrame(() => {
      activeTab.current?.scrollIntoView({ block: "nearest", inline: "nearest" })
      if (orphaned !== null && droppedToBody) {
        const heir = documents[Math.min(orphaned, documents.length - 1)]
        const tab = heir ? tabs.current.get(heir.path) : undefined
        if (tab) {
          tab.focus()
          return
        }
      }
      if (restoreFocus.current || follow) {
        restoreFocus.current = false
        activeTab.current?.focus()
      }
    })
    return () => cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePath, documents.length])

  // Moving a tab takes its element out of the page and puts it back, and the
  // focus does not come back with it. Given back once: the documents change at
  // every keystroke, and later ones belong to the text.
  const movedPath = useRef<string | null>(null)
  const [movedTo, setMovedTo] = useState("")
  const drag = useTabDrag(onMove)
  useLayoutEffect(() => {
    if (!movedPath.current) return
    const tab = tabs.current.get(movedPath.current)
    movedPath.current = null
    tab?.focus()
    tab?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [documents])

  const activateFromKeyboard = (index: number) => {
    const document = documents[index]
    if (!document) return
    tabs.current.get(document.path)?.focus()
    restoreFocus.current = true
    onActivate(document.path)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    // The close button is no longer its own tab stop, so the tab itself has to
    // offer closing - which is what a tablist with closable tabs conventionally
    // does anyway.
    if (event.key === "Delete" || event.key === "Backspace") {
      const document = documents[index]
      if (!document) return
      event.preventDefault()
      closedIndex.current = index
      onClose(document.path)
      return
    }
    if (event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      // With Command as well it is Back and Forward, the window's.
      if (event.metaKey || event.ctrlKey) return
      event.preventDefault()
      const slot = event.key === "ArrowLeft" ? index - 1 : index + 2
      if (slot < 0 || slot > documents.length) return
      movedPath.current = documents[index].path
      setMovedTo(`${labels[index]}, tab ${event.key === "ArrowLeft" ? index : index + 2} of ${documents.length}`)
      onMove(documents[index].path, slot)
      return
    }
    let nextIndex: number | null = null
    if (event.key === "ArrowRight") nextIndex = (index + 1) % documents.length
    if (event.key === "ArrowLeft") nextIndex = (index - 1 + documents.length) % documents.length
    if (event.key === "Home") nextIndex = 0
    if (event.key === "End") nextIndex = documents.length - 1
    if (nextIndex === null) return
    event.preventDefault()
    activateFromKeyboard(nextIndex)
  }

  return (
    <>
    <div
      className="flex min-w-0 flex-1 self-stretch overflow-x-auto [&::-webkit-scrollbar]:h-[3px] [&::-webkit-scrollbar-thumb]:border-0"
      role="tablist"
      {...drag.strip}
      aria-label={t("Open documents")}
    >
      {documents.map((document, index) => {
        const active = activePath === document.path
        return (
          <TabMenu key={document.path} label={labels[index]} path={document.path} paths={documents.map((each) => each.path)} onClose={onClose} onMove={onMove}>
          <div
            data-tab-slot
            {...drag.tab(document.path)}
            className={cn(
              "group relative flex h-full min-w-32 max-w-52 items-center border-e text-xs transition-colors",
              active ? "bg-background text-foreground" : "text-muted-foreground hover:bg-sidebar-accent",
            )}
          >
            {/* The spine carries over from the file tree onto the open tab. */}
            {active && <span aria-hidden className="absolute inset-x-0 top-0 h-0.5 bg-spine" />}
            {(drag.slot === index || (drag.slot === documents.length && index === documents.length - 1)) && (
              <span aria-hidden data-testid="tab-drop-slot" className={cn("absolute inset-y-0 z-10 w-0.5 bg-spine", drag.slot === index ? "start-0" : "end-0")} />
            )}
            <button
              id={documentTabId(document.path)}
              ref={(element) => {
                if (element) tabs.current.set(document.path, element)
                else tabs.current.delete(document.path)
                if (active) activeTab.current = element
              }}
              type="button"
              role="tab"
              // The dot beside this tab is aria-hidden, so unsaved edits were the
              // one state in this bar told to a single sense - and it is the state
              // that decides whether closing the tab raises "Close without
              // saving?". The footer's save state speaks only for the document in
              // front of the reader, so a background tab said nothing at all. The
              // visible label stays inside the name, so speaking the label still
              // reaches the tab.
              aria-label={document.dirty || changed.has(document.path)
                ? `${labels[index]}${document.dirty ? t(", unsaved changes") : ""}${changed.has(document.path) ? t(", changed outside MDWN") : ""}` : undefined}
              aria-selected={active}
              aria-controls={DOCUMENT_PANEL_ID}
              aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
              tabIndex={active || (!activePath && index === 0) ? 0 : -1}
              className={cn("min-w-0 flex-1 truncate ps-3 pe-1 text-left", active && "font-medium")}
              onClick={() => onActivate(document.path)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              title={document.path}
            >
              {labels[index]}
            </button>
            <span className="relative me-1.5 grid size-5 shrink-0 place-items-center">
              {!document.dirty && changed.has(document.path) && <ChangedMark className="transition-opacity group-hover:opacity-0" />}
              {document.dirty && (
                <span aria-hidden className="size-1.5 bg-spine transition-opacity group-hover:opacity-0" />
              )}
              <button
                type="button"
                className="absolute inset-0 grid place-items-center opacity-0 transition-opacity hover:bg-muted focus-visible:opacity-100 group-hover:opacity-100"
                aria-label={t("Close {name}", { name: labels[index] })}
                // The roving tabIndex covered the tabs but not these, so every
                // open document added a stop: eight open documents put ten stops
                // in the header. A tab and its close are one stop together.
                tabIndex={-1}
                onClick={() => onClose(document.path)}
              >
                <X className="size-3" />
              </button>
            </span>
          </div>
          </TabMenu>
        )
      })}
    </div>
    <span role="status" className="sr-only">{movedTo}</span>
    </>
  )
}
