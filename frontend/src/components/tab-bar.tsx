import { X } from "lucide-react"
import { useEffect, useRef } from "react"

import { cn } from "@/lib/utils"
import type { DocumentSession } from "@/types"

interface TabBarProps {
  documents: DocumentSession[]
  activePath: string | null
  onActivate: (path: string) => void
  onClose: (path: string) => void
}

export function TabBar({ documents, activePath, onActivate, onClose }: TabBarProps) {
  const strip = useRef<HTMLDivElement>(null)

  // The strip scrolls once a handful of documents are open, and opening one
  // from the tree does not move it, so the tab you are editing can sit off
  // screen with no way to reach it in a window that has no scrollbar. A tab
  // that was just appended has no geometry yet, so wait for layout before
  // asking the browser to reveal it.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      strip.current
        ?.querySelector('[role="tab"][aria-selected="true"]')
        ?.scrollIntoView({ block: "nearest", inline: "nearest" })
    })
    return () => cancelAnimationFrame(frame)
  }, [activePath, documents.length])

  return (
    <div ref={strip} className="flex min-w-0 flex-1 self-stretch overflow-x-auto" role="tablist">
      {documents.map((document) => {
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
              type="button"
              role="tab"
              aria-selected={active}
              className={cn("min-w-0 flex-1 truncate ps-3 pe-1 text-left", active && "font-medium")}
              onClick={() => onActivate(document.path)}
            >
              {document.name.replace(/\.(md|markdown)$/i, "")}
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
