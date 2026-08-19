import { useMemo } from "react"

import { FileTree } from "@/components/file-tree"
import { ThemeToggle } from "@/components/theme-toggle"
import { Separator } from "@/components/ui/separator"
import type { ThemeMode } from "@/lib/theme"
import type { WorkspaceEntry, WorkspaceSnapshot } from "@/types"

interface WorkspaceSidebarProps {
  snapshot: WorkspaceSnapshot
  activePath: string | null
  themeMode: ThemeMode
  favoritePaths: ReadonlySet<string>
  width: number
  onOpenDocument: (path: string) => Promise<void>
  onCycleTheme: () => void
  onToggleFavorite: (path: string) => void
  onRename: (entry: WorkspaceEntry) => void
  onTrash: (entry: WorkspaceEntry) => void
  onMove: (path: string, targetFolder: string) => Promise<void>
  onSetLabel: (path: string, label: number) => void
  onChooseIcon: (path: string) => void
  onResetIcon: (path: string) => void
  trashSupported: boolean
  trashDisplayName: string
  onResizeStart: (event: React.PointerEvent) => void
  onResizeBy: (delta: number) => void
}

function countDocuments(entries: WorkspaceEntry[]): number {
  return entries.reduce((total, entry) => total + (entry.isDir ? countDocuments(entry.children ?? []) : 1), 0)
}

function indexEntries(entries: WorkspaceEntry[], result = new Map<string, WorkspaceEntry>()) {
  for (const entry of entries) {
    result.set(entry.path, entry)
    if (entry.children) indexEntries(entry.children, result)
  }
  return result
}

export function WorkspaceSidebar({
  snapshot,
  activePath,
  themeMode,
  favoritePaths,
  width,
  onOpenDocument,
  onCycleTheme,
  onToggleFavorite,
  onRename,
  onTrash,
  onMove,
  onSetLabel,
  onChooseIcon,
  onResetIcon,
  trashSupported,
  trashDisplayName,
  onResizeStart,
  onResizeBy,
}: WorkspaceSidebarProps) {
  const total = useMemo(() => countDocuments(snapshot.tree), [snapshot.tree])
  const favorites = useMemo(() => {
    const entries = indexEntries(snapshot.tree)
    return [...favoritePaths].map((path) => entries.get(path)).filter((entry): entry is WorkspaceEntry => Boolean(entry))
  }, [favoritePaths, snapshot.tree])

  return (
    <aside className="mdwn-sidebar relative flex shrink-0 flex-col border-e bg-sidebar font-sans text-sidebar-foreground" style={{ width }}>
      <div className="flex min-h-0 flex-1 flex-col">
        <SectionLabel>Favorites</SectionLabel>
        {favorites.length > 0 ? (
          <FileTree entries={favorites} activePath={activePath} favoritePaths={favoritePaths} onOpen={onOpenDocument} onToggleFavorite={onToggleFavorite} onRename={onRename} onTrash={onTrash} onMove={onMove} onSetLabel={onSetLabel} onChooseIcon={onChooseIcon} onResetIcon={onResetIcon} trashSupported={trashSupported} trashDisplayName={trashDisplayName} ariaLabel="Favorite files and folders" />
        ) : (
          <p className="px-4 pb-4 leading-5 text-muted-foreground">Star a file or folder to keep it here.</p>
        )}
        <Separator />
        <SectionLabel>Files</SectionLabel>
        <FileTree entries={snapshot.tree} activePath={activePath} favoritePaths={favoritePaths} onOpen={onOpenDocument} onToggleFavorite={onToggleFavorite} onRename={onRename} onTrash={onTrash} onMove={onMove} onSetLabel={onSetLabel} onChooseIcon={onChooseIcon} onResetIcon={onResetIcon} trashSupported={trashSupported} trashDisplayName={trashDisplayName} rootDropPath={snapshot.path} ariaLabel="Workspace files" grow />
      </div>
      <Separator />
      <footer className="flex h-10 shrink-0 items-center justify-between ps-4 pe-2">
        <span className="text-muted-foreground">
          {total} {total === 1 ? "document" : "documents"}
        </span>
        <ThemeToggle mode={themeMode} onCycle={onCycleTheme} />
      </footer>
      <div
        role="separator"
        aria-label="Resize sidebar"
        aria-orientation="vertical"
        aria-valuenow={width}
        aria-valuemin={196}
        aria-valuemax={420}
        tabIndex={0}
        className="absolute inset-y-0 -end-0.5 z-20 w-1 cursor-col-resize bg-transparent transition-colors hover:bg-spine/50 focus-visible:bg-spine/70"
        onPointerDown={onResizeStart}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") {
            event.preventDefault()
            onResizeBy(-12)
          }
          if (event.key === "ArrowRight") {
            event.preventDefault()
            onResizeBy(12)
          }
        }}
      />
    </aside>
  )
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <h2 className="shrink-0 px-4 pb-2 pt-4 font-medium text-muted-foreground">{children}</h2>
}
