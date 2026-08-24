import { X } from "lucide-react"
import { useEffect, useRef, type KeyboardEvent } from "react"

import { pathSegments } from "@/lib/remap-path"
import { cn } from "@/lib/utils"
import type { DocumentSession } from "@/types"

export const DOCUMENT_PANEL_ID = "document-editor-panel"

export function documentTabId(path: string) {
  return `document-tab-${encodeURIComponent(path)}`
}

interface TabBarProps {
  documents: DocumentSession[]
  activePath: string | null
  onActivate: (path: string) => void
  onClose: (path: string) => void
}

function documentStem(name: string) {
  return name.replace(/\.(md|markdown)$/i, "")
}

function ancestorPrefix(ancestors: string[], depth: number) {
  return depth ? ancestors.slice(-depth).join("/") : ""
}

/** Add the shortest set of ancestors that makes duplicate document names
    unique. Both slash styles are accepted because sessions can be opened from
    a Windows workspace while the UI itself uses one portable separator. */
function tabLabels(documents: DocumentSession[]) {
  const entries = documents.map((document) => {
    const parts = pathSegments(document.path)
    return {
      stem: documentStem(document.name),
      name: document.name,
      ancestors: parts.slice(0, -1),
    }
  })
  const counts = new Map<string, number>()
  for (const entry of entries) counts.set(entry.stem, (counts.get(entry.stem) ?? 0) + 1)
  const depths = entries.map((entry) => (counts.get(entry.stem) ?? 0) > 1 ? 1 : 0)

  let changed = true
  while (changed) {
    const labels = entries.map((entry, index) => {
      const depth = depths[index]
      const prefix = ancestorPrefix(entry.ancestors, depth)
      return prefix ? `${prefix}/${entry.stem}` : entry.stem
    })
    const collisions = new Map<string, number[]>()
    labels.forEach((label, index) => collisions.set(label, [...(collisions.get(label) ?? []), index]))
    changed = false
    for (const indexes of collisions.values()) {
      if (indexes.length < 2) continue
      for (const index of indexes) {
        if (depths[index] < entries[index].ancestors.length) {
          depths[index] += 1
          changed = true
        }
      }
    }
  }

  const labels = entries.map((entry, index) => {
    const prefix = ancestorPrefix(entry.ancestors, depths[index])
    return prefix ? `${prefix}/${entry.stem}` : entry.stem
  })
  const finalCounts = new Map<string, number>()
  for (const label of labels) finalCounts.set(label, (finalCounts.get(label) ?? 0) + 1)
  const nameCounts = new Map<string, number>()
  for (const entry of entries) nameCounts.set(entry.name, (nameCounts.get(entry.name) ?? 0) + 1)
  return labels.map((label, index) => {
    if ((finalCounts.get(label) ?? 0) < 2) return label
    if ((nameCounts.get(entries[index].name) ?? 0) < 2) return entries[index].name
    const prefix = ancestorPrefix(entries[index].ancestors, depths[index])
    return prefix ? `${prefix}/${entries[index].name}` : entries[index].name
  })
}

export function TabBar({ documents, activePath, onActivate, onClose }: TabBarProps) {
  const activeTab = useRef<HTMLButtonElement>(null)
  const labels = tabLabels(documents)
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
    const frame = requestAnimationFrame(() => {
      activeTab.current?.scrollIntoView({ block: "nearest", inline: "nearest" })
      if (restoreFocus.current || follow) {
        restoreFocus.current = false
        activeTab.current?.focus()
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [activePath, documents.length])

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
      onClose(document.path)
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
    <div
      className="flex min-w-0 flex-1 self-stretch overflow-x-auto"
      role="tablist"
      aria-label="Open documents"
    >
      {documents.map((document, index) => {
        const active = activePath === document.path
        return (
          <div
            key={document.path}
            className={cn(
              "group relative flex h-full min-w-32 max-w-52 items-center border-e text-xs transition-colors",
              active ? "bg-background text-foreground" : "text-muted-foreground hover:bg-sidebar-accent",
            )}
          >
            {/* The spine carries over from the file tree onto the open tab. */}
            {active && <span aria-hidden className="absolute inset-x-0 top-0 h-0.5 bg-spine" />}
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
              aria-label={document.dirty ? `${labels[index]}, unsaved changes` : undefined}
              aria-selected={active}
              aria-controls={DOCUMENT_PANEL_ID}
              tabIndex={active || (!activePath && index === 0) ? 0 : -1}
              className={cn("min-w-0 flex-1 truncate ps-3 pe-1 text-left", active && "font-medium")}
              onClick={() => onActivate(document.path)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              title={document.path}
            >
              {labels[index]}
            </button>
            <span className="relative me-1.5 grid size-5 shrink-0 place-items-center">
              {document.dirty && (
                <span aria-hidden className="size-1.5 bg-spine transition-opacity group-hover:opacity-0" />
              )}
              <button
                type="button"
                className="absolute inset-0 grid place-items-center opacity-0 transition-opacity hover:bg-muted focus-visible:opacity-100 group-hover:opacity-100"
                aria-label={`Close ${labels[index]}`}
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
        )
      })}
    </div>
  )
}
