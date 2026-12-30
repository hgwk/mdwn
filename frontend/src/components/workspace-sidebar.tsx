import { ChevronsDownUp, ClockArrowDown, FilePlus, FolderOpen, FolderPlus } from "lucide-react"
import { useLayoutEffect, useMemo, useRef } from "react"

import { ManyChangedDocuments } from "@/components/changed-mark"
import { FileTree } from "@/components/file-tree"
import { DOCUMENT_PANEL_ID } from "@/components/tab-bar"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { PaneResizeHandle } from "@/components/pane-resize-handle"
import { sidebarWidthRange } from "@/hooks/use-sidebar-width"
import { useTreeOrder } from "@/hooks/use-tree-order"
import { inOrder } from "@/lib/tree-order"
import type { ThemeMode } from "@/lib/theme"
import { countDocuments } from "@/lib/count-documents"
import type { WorkspaceEntry, WorkspaceSnapshot } from "@/types"
import { collapseAllFolders } from "@/lib/collapse-folders"
import { t } from "@/lib/i18n"

interface WorkspaceSidebarProps {
  /** The widest the sidebar can be drawn right now, which the room decides.
      Announced as the separator's maximum so End lands where it is promised. */
  widthMaximum: number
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
  onSetIcon: (path: string, icon: string, expectedIdentity: string) => Promise<void>
  onResetIcon: (path: string, expectedIdentity: string) => void
  onNewDocument: () => void
  onNewFolder: () => void
  onOpenWorkspace: () => void
  trashSupported: boolean
  trashDisplayName: string
  onResizeStart: (event: React.PointerEvent) => void
  onResizeBy: (delta: number) => void
  onResizeReset: () => void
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
  widthMaximum,
  onOpenDocument,
  onCycleTheme,
  onToggleFavorite,
  onRename,
  onRenameTo,
  onTrash,
  onMoveRequest,
  onMove,
  onSetLabel,
  onSetIcon,
  onResetIcon,
  onNewDocument,
  onNewFolder,
  onOpenWorkspace,
  trashSupported,
  trashDisplayName,
  onResizeStart,
  onResizeBy,
  onResizeReset,
}: WorkspaceSidebarProps) {
  const emptyNote = useRef<HTMLParagraphElement>(null)
  // Hiding the sidebar takes whatever row the reader was on out of the page, and
  // the focus with it. It goes to the document, or to the note where there is none.
  const pane = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const drawn = pane.current
    return () => {
      if (!drawn?.contains(document.activeElement)) return
      document.querySelector<HTMLElement>(`#${DOCUMENT_PANEL_ID} :is([contenteditable="true"], [role="note"])`)?.focus()
    }
  }, [])
  const { order, toggle: toggleOrder } = useTreeOrder()
  const documents = useMemo(() => inOrder(snapshot.tree, order), [snapshot.tree, order])
  const total = useMemo(() => countDocuments(snapshot.tree), [snapshot.tree])
  const skippedLinks = snapshot.skippedLinks ?? 0
  const unreadableFolders = snapshot.unreadableFolders ?? 0
  const skippedEntries = snapshot.skippedEntries ?? 0
  const favorites = useMemo(() => {
    const entries = indexEntries(snapshot.tree)
    return [...favoritePaths].map((path) => entries.get(path)).filter((entry): entry is WorkspaceEntry => Boolean(entry))
  }, [favoritePaths, snapshot.tree])

  return (
    <aside ref={pane} aria-label={t("Workspace")} className="mdwn-sidebar relative flex shrink-0 flex-col border-e bg-sidebar font-sans text-sidebar-foreground" style={{ width }}>
      <div className="flex min-h-0 flex-1 flex-col">
        <SectionLabel>{t("Favorites")}</SectionLabel>
        {favorites.length > 0 ? (
          <FileTree entries={favorites} activePath={activePath} favoritePaths={favoritePaths} onOpen={onOpenDocument} onToggleFavorite={onToggleFavorite} onRename={onRename} onRenameTo={onRenameTo} onTrash={onTrash} onMoveRequest={onMoveRequest} onMove={onMove} onSetLabel={onSetLabel} onSetIcon={onSetIcon} onResetIcon={onResetIcon} trashSupported={trashSupported} trashDisplayName={trashDisplayName} sidebarWidth={width} ariaLabel={t("Favorite documents and folders")} collapsed />
        ) : (
          <p className="px-4 pb-4 leading-5 text-muted-foreground">{t("Star a document or folder to keep it here.")}</p>
        )}
        <Separator />
        {/* Creating acts on this tree, so the controls sit on its heading. The
            window bar is left with only what governs the window. */}
        <SectionLabel
          actions={
            <>
              <IconAction label={t("New document")} onClick={onNewDocument}><FilePlus /></IconAction>
              <IconAction label={t("New folder")} onClick={onNewFolder}><FolderPlus /></IconAction>
              <IconAction label={t("Sort by date modified")} pressed={order === "modified"} onClick={toggleOrder}><ClockArrowDown /></IconAction>
              <IconAction label={t("Collapse all folders")} onClick={collapseAllFolders}><ChevronsDownUp /></IconAction>
            </>
          }
        >
          {t("Documents")}
        </SectionLabel>
        <ManyChangedDocuments />
        {/* Favorites explains itself when empty; this section did not, so a folder
            MDWN can list nothing from looked like a broken app. Beside the tree
            rather than instead of it, because the empty tree is still where a drop
            lands. What is missing and why is the footer's job. */}
        {snapshot.tree.length === 0 && (
          /* Focusable so the tree has somewhere to put a reader whose last row
             was trashed under them, the way closing the last document puts them
             on the empty document panel. role=note because that is what it is -
             not a control, and not a tree with nothing in it. */
          <p ref={emptyNote} role="note" tabIndex={-1} className="px-4 pb-4 leading-5 text-muted-foreground outline-none">
            {t("No .md or .markdown documents here.")}
          </p>
        )}
        <FileTree entries={documents} activePath={activePath} favoritePaths={favoritePaths} onOpen={onOpenDocument} onToggleFavorite={onToggleFavorite} onRename={onRename} onRenameTo={onRenameTo} onTrash={onTrash} onMoveRequest={onMoveRequest} onMove={onMove} onSetLabel={onSetLabel} onSetIcon={onSetIcon} onResetIcon={onResetIcon} trashSupported={trashSupported} trashDisplayName={trashDisplayName} emptyFocus={() => emptyNote.current} rootDropPath={snapshot.path} rootDropIdentity={snapshot.identity ?? ""} sidebarWidth={width} ariaLabel={t("Workspace documents")} grow />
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
                  aria-label={t("Open a different folder")}
                  className="min-w-0 shrink justify-start gap-2 font-medium"
                  onClick={onOpenWorkspace}
                />
              }
            >
              <FolderOpen className="size-3 shrink-0" />
              <span className="truncate">{snapshot.name}</span>
            </TooltipTrigger>
            <TooltipContent side="top">{t("Open a different folder")}</TooltipContent>
          </Tooltip>
          {/* Allowed to give way. It used to refuse to shrink or wrap at all,
              which at the narrowest sidebar - 196px - ran it sixteen pixels past
              the edge and straight across the theme toggle, cut off with no
              ellipsis to say so. Protecting it that way is what pushed it out:
              the block holding it could not shrink either, so it had nowhere to
              go but over the control beside it. Both parts of the line shorten
              now, and say so with an ellipsis - the counts faster, so the folder
              name stays readable. The name is the part that says where you are,
              and this line is the only place in the window that carries it. */}
          <span className="min-w-0 shrink-[4] truncate text-muted-foreground">
            · {t(total === 1 ? "{count} document" : "{count} documents", { count: total })}
            {/* The scan passes symbolic links over on purpose - neither displayed
                nor followed - and said nothing about it, so a note a reader can
                see in Finder was simply absent here. Counted where the documents
                are already counted, and silent when there are none to report. */}
            {skippedLinks > 0 && (
              <> · {t(skippedLinks === 1 ? "{count} symbolic link skipped" : "{count} symbolic links skipped", { count: skippedLinks })}</>
            )}
            {/* A folder the account cannot read is not allowed to fail the scan of
                every other folder, and the row it leaves behind expands to nothing
                - measured in the running app at mode 000, indistinguishable from an
                empty folder. Counted apart from the links above: those are passed
                over on purpose and this one is not. */}
            {unreadableFolders > 0 && (
              <> · {t(unreadableFolders === 1 ? "{count} folder could not be read" : "{count} folders could not be read", { count: unreadableFolders })}</>
            )}
            {/* Neither a real file nor a real folder - a named pipe, a socket, a
                device. The scan has to pass these over: it opens every document it
                lists, and opening a pipe waits for a writer, so one called pipe.md
                stopped the workspace opening at all. Said apart from the links
                above, because a pipe is not a link. */}
            {skippedEntries > 0 && (
              <> · {t(skippedEntries === 1 ? "{count} entry is not a file or folder" : "{count} entries are not files or folders", { count: skippedEntries })}</>
            )}
          </span>
        </div>
        <ThemeToggle mode={themeMode} onCycle={onCycleTheme} />
      </footer>
      <PaneResizeHandle
        label={t("Resize sidebar")}
        edge="start"
        width={width}
        range={{ minimum: sidebarWidthRange.minimum, maximum: widthMaximum }}
        onPointerDown={onResizeStart}
        onResizeBy={onResizeBy}
        onReset={onResizeReset}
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

function IconAction({ label, pressed, onClick, children }: { label: string; pressed?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip>
      {/* icon-xs draws its glyph at size-3, the size every icon in this tree
          uses. At icon-sm they were the largest things in the sidebar. */}
      <TooltipTrigger render={<Button variant="ghost" size="icon-xs" aria-label={label} aria-pressed={pressed} className={pressed ? "bg-sidebar-accent" : undefined} onClick={onClick} />}>
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  )
}
