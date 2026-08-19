import { X } from "lucide-react"
import { useEffect, useRef, type KeyboardEvent } from "react"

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

/** Two documents can share a name in different folders. Left alone the tabs
    read identically, which invites editing the wrong file, so a clashing name
    carries its parent folder. */
function tabLabels(documents: DocumentSession[]) {
  const stems = documents.map((document) => document.name.replace(/\.(md|markdown)$/i, ""))
  const seen = new Map<string, number>()
  for (const stem of stems) seen.set(stem, (seen.get(stem) ?? 0) + 1)
  return stems.map((stem, index) => {
    if ((seen.get(stem) ?? 0) < 2) return stem
    const parent = documents[index].path.split("/").slice(-2, -1)[0]
    return parent ? `${parent}/${stem}` : stem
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
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      activeTab.current?.scrollIntoView({ block: "nearest", inline: "nearest" })
    })
    return () => cancelAnimationFrame(frame)
  }, [activePath, documents.length])

  const activateFromKeyboard = (index: number) => {
    const document = documents[index]
    if (!document) return
    tabs.current.get(document.path)?.focus()
    onActivate(document.path)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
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
                aria-label={`Close ${document.name}`}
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
