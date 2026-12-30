import { PanelLeftClose, PanelLeftOpen } from "lucide-react"

import { TabBar } from "@/components/tab-bar"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Wordmark } from "@/components/wordmark"
import { trafficLightInset } from "@/lib/platform"
import type { DocumentSession } from "@/types"
import { t } from "@/lib/i18n"

interface WindowHeaderProps {
  sidebarOpen: boolean
  onToggleSidebar: () => void
  documents: DocumentSession[]
  activePath: string | null
  onActivate: (path: string) => void
  onClose: (...paths: string[]) => void | Promise<unknown>
  onMove: (path: string, slot: number) => void
}

export function WindowHeader({
  sidebarOpen, onToggleSidebar, documents, activePath, onActivate, onClose, onMove,
}: WindowHeaderProps) {
  // One window-wide bar carrying only what governs the window: the traffic
  // lights, the sidebar, and the tabs. Everything that belongs to the workspace
  // or to the open document sits beside that thing instead.
  return (
    <header
      className="drag-region flex h-13 shrink-0 items-center gap-1 border-b bg-sidebar pe-0"
      style={{ paddingInlineStart: trafficLightInset || undefined }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="ms-1 shrink-0"
              aria-label={sidebarOpen ? t("Hide the sidebar") : t("Show the sidebar")}
              onClick={onToggleSidebar}
            />
          }
        >
          {sidebarOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
        </TooltipTrigger>
        <TooltipContent side="bottom">{sidebarOpen ? t("Hide the sidebar") : t("Show the sidebar")}</TooltipContent>
      </Tooltip>
      <TabBar
        documents={documents}
        activePath={activePath}
        onActivate={onActivate}
        onClose={onClose}
        onMove={onMove}
      />
      <Wordmark className="me-3 ms-2 h-4 shrink-0 text-muted-foreground/70" />
    </header>
  )
}
