import { FilePlus, FolderOpen, FolderPlus, SlidersHorizontal } from "lucide-react"
import { useMemo } from "react"

import { FileTree } from "@/components/file-tree"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { sidebarWidthRange } from "@/hooks/use-sidebar-width"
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
  onRenameTo: (entry: WorkspaceEntry, name: string) => Promise<void>
  onTrash: (entry: WorkspaceEntry) => void
  onMoveRequest: (entry: WorkspaceEntry) => void
  onMove: (path: string, targetFolder: string, sourceIdentity: string, targetIdentity: string) => Promise<void>
  onSetLabel: (path: string, label: number, expectedIdentity: string) => void
  onSetIconRequest: (entry: WorkspaceEntry) => void
  onResetIcon: (path: string, expectedIdentity: string) => void
  onNewDocument: () => void
  onNewFolder: () => void
  onOpenWorkspace: () => void
  onOpenSettings: () => void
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
  onRenameTo,
  onTrash,
  onMoveRequest,
  onMove,
  onSetLabel,
  onSetIconRequest,
  onResetIcon,
  onNewDocument,
  onNewFolder,
  onOpenWorkspace,
  onOpenSettings,
  trashSupported,
  trashDisplayName,
  onResizeStart,
  onResizeBy,
}: WorkspaceSidebarProps) {
  const total = useMemo(() => countDocuments(snapshot.tree), [snapshot.tree])
  const skippedLinks = snapshot.skippedLinks ?? 0
  const favorites = useMemo(() => {
    const entries = indexEntries(snapshot.tree)
    return [...favoritePaths].map((path) => entries.get(path)).filter((entry): entry is WorkspaceEntry => Boolean(entry))
  }, [favoritePaths, snapshot.tree])

  return (
    <aside className="mdwn-sidebar relative flex shrink-0 flex-col border-e bg-sidebar font-sans text-sidebar-foreground" style={{ width }}>
      <div className="flex min-h-0 flex-1 flex-col">
        <SectionLabel>Favorites</SectionLabel>
        {favorites.length > 0 ? (
          <FileTree entries={favorites} activePath={activePath} favoritePaths={favoritePaths} onOpen={onOpenDocument} onToggleFavorite={onToggleFavorite} onRename={onRename} onRenameTo={onRenameTo} onTrash={onTrash} onMoveRequest={onMoveRequest} onMove={onMove} onSetLabel={onSetLabel} onSetIconRequest={onSetIconRequest} onResetIcon={onResetIcon} trashSupported={trashSupported} trashDisplayName={trashDisplayName} ariaLabel="Favorite documents and folders" collapsed />
        ) : (
          <p className="px-4 pb-4 leading-5 text-muted-foreground">Star a document or folder to keep it here.</p>
        )}
        <Separator />
        {/* Creating acts on this tree, so the controls sit on its heading. The
            window bar is left with only what governs the window. */}
        <SectionLabel
          actions={
            <>
              <IconAction label="New document" onClick={onNewDocument}><FilePlus /></IconAction>
              <IconAction label="New folder" onClick={onNewFolder}><FolderPlus /></IconAction>
            </>
          }
        >
          Documents
        </SectionLabel>
        {/* Favorites explains itself when empty; this section did not, so a folder
            MDWN can list nothing from looked like a broken app. Beside the tree
            rather than instead of it, because the empty tree is still where a drop
            lands. What is missing and why is the footer's job. */}
        {snapshot.tree.length === 0 && (
          <p className="px-4 pb-4 leading-5 text-muted-foreground">
            No .md or .markdown documents here.
          </p>
        )}
        <FileTree entries={snapshot.tree} activePath={activePath} favoritePaths={favoritePaths} onOpen={onOpenDocument} onToggleFavorite={onToggleFavorite} onRename={onRename} onRenameTo={onRenameTo} onTrash={onTrash} onMoveRequest={onMoveRequest} onMove={onMove} onSetLabel={onSetLabel} onSetIconRequest={onSetIconRequest} onResetIcon={onResetIcon} trashSupported={trashSupported} trashDisplayName={trashDisplayName} rootDropPath={snapshot.path} rootDropIdentity={snapshot.identity ?? ""} ariaLabel="Workspace documents" grow />
      </div>
      <Separator />
      {/* “which folder, how many documents” belongs in one line. Splitting the
          folder name to the top of the window hid that relationship. */}
      <footer className="flex h-10 shrink-0 items-center justify-between gap-1 ps-2 pe-2">
        <div className="flex min-w-0 items-center">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Open a different folder"
                  className="min-w-0 shrink justify-start gap-2 font-medium"
                  onClick={onOpenWorkspace}
                />
              }
            >
              <FolderOpen className="size-3 shrink-0" />
              <span className="truncate">{snapshot.name}</span>
            </TooltipTrigger>
            <TooltipContent side="top">Open a different folder</TooltipContent>
          </Tooltip>
          <span className="shrink-0 whitespace-nowrap text-muted-foreground">
            · {total} {total === 1 ? "document" : "documents"}
            {/* The scan passes symbolic links over on purpose - neither displayed
                nor followed - and said nothing about it, so a note a reader can
                see in Finder was simply absent here. Counted where the documents
                are already counted, and silent when there are none to report. */}
            {skippedLinks > 0 && (
              <> · {skippedLinks} {skippedLinks === 1 ? "symbolic link" : "symbolic links"} skipped</>
            )}
          </span>
        </div>
        <ThemeToggle mode={themeMode} onCycle={onCycleTheme} />
        {/* Beside the theme toggle: both are about the window rather than about
            any document, and the toggle is the one setting that also lives in
            the page it opens. */}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                className="shrink-0 px-2"
                aria-label="Settings"
                onClick={onOpenSettings}
              />
            }
          >
            <SlidersHorizontal className="size-3" />
          </TooltipTrigger>
          <TooltipContent side="top">Settings</TooltipContent>
        </Tooltip>
      </footer>
      <div
        role="separator"
        aria-label="Resize sidebar"
        aria-orientation="vertical"
        aria-valuenow={width}
        aria-valuemin={sidebarWidthRange.minimum}
        aria-valuemax={sidebarWidthRange.maximum}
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
          // Home and End are what the tab strip and the tree already answer, so
          // the separator answers them too rather than being the one control
          // that only creeps.
          if (event.key === "Home") {
            event.preventDefault()
            onResizeBy(sidebarWidthRange.minimum - width)
          }
          if (event.key === "End") {
            event.preventDefault()
            onResizeBy(sidebarWidthRange.maximum - width)
          }
        }}
      />
    </aside>
  )
}

function SectionLabel({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-1 pb-2 pe-2 ps-4 pt-4">
      <h2 className="min-w-0 truncate font-medium text-muted-foreground">{children}</h2>
      {/* The negative margin keeps a heading with actions the same height as one
          without, so the two sections keep one rhythm. The buttons reach into
          the padding, which is empty either way. */}
      {actions && <div className="-my-2 flex shrink-0 items-center">{actions}</div>}
    </div>
  )
}

function IconAction({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip>
      {/* icon-xs draws its glyph at size-3, the size every icon in this tree
          uses. At icon-sm they were the largest things in the sidebar. */}
      <TooltipTrigger render={<Button variant="ghost" size="icon-xs" aria-label={label} onClick={onClick} />}>
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  )
}
