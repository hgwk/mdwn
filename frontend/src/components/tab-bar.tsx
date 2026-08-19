import { X } from "lucide-react"

import { cn } from "@/lib/utils"
import type { DocumentSession } from "@/types"

interface TabBarProps {
  documents: DocumentSession[]
  activePath: string | null
  onActivate: (path: string) => void
  onClose: (path: string) => void
}

export function TabBar({ documents, activePath, onActivate, onClose }: TabBarProps) {
  return (
    <div className="flex min-w-0 flex-1 self-stretch overflow-x-auto" role="tablist">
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
