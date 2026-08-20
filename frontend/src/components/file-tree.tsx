import { ChevronRight, FileImage, FileText, Folder, Pencil, RotateCcw, Star, StarOff, Tag, Trash2 } from "lucide-react"
import { memo, useState } from "react"

import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger, ContextMenuTrigger } from "@/components/ui/context-menu"
import { finderLabelColor, finderLabels } from "@/lib/finder-label"
import { cn } from "@/lib/utils"
import type { WorkspaceEntry } from "@/types"

interface FileTreeProps {
  entries: WorkspaceEntry[]
  activePath: string | null
  favoritePaths: ReadonlySet<string>
  onOpen: (path: string) => Promise<void>
  onToggleFavorite: (path: string) => void
  onRename: (entry: WorkspaceEntry) => void
  onTrash: (entry: WorkspaceEntry) => void
  onMove: (path: string, targetFolder: string) => Promise<void>
  onSetLabel: (path: string, label: number) => void
  onChooseIcon: (path: string) => void
  onResetIcon: (path: string) => void
  trashSupported: boolean
  trashDisplayName: string
  rootDropPath?: string
  ariaLabel?: string
  grow?: boolean
  depth?: number
  /** Starring one folder doubled the sidebar - 2002 rows became 4003 in the
      running app - because this section drew the starred folder's whole subtree
      while the workspace tree below already had it expanded. Collapsed costs no
      capability: the folder is still there to open. */
  collapsed?: boolean
}

const rowBase = "group relative flex h-8 w-full items-center transition-colors focus-within:z-10 hover:bg-sidebar-accent"

export function FileTree(props: FileTreeProps) {
  const { entries, depth = 0, grow = false, ariaLabel, rootDropPath, onMove } = props
  // Spreading every prop onto a row handed it activePath, so changing the
  // selection re-rendered the whole tree - two thirds of a second in a five
  // thousand document workspace. A row is given only what it draws, and
  // memoised, so a selection change touches the two rows that changed.
  const actions: RowActions = {
    onOpen: props.onOpen,
    onToggleFavorite: props.onToggleFavorite,
    onRename: props.onRename,
    onTrash: props.onTrash,
    onMove: props.onMove,
    onSetLabel: props.onSetLabel,
    onChooseIcon: props.onChooseIcon,
    onResetIcon: props.onResetIcon,
    trashSupported: props.trashSupported,
    trashDisplayName: props.trashDisplayName,
  }
  const content = entries.map((entry) => entry.isDir
    ? <Directory key={entry.path} entry={entry} {...props} depth={depth} />
    : <MemoFileRow
        key={entry.path}
        entry={entry}
        active={props.activePath === entry.path}
        favorite={props.favoritePaths.has(entry.path)}
        depth={depth}
        {...actions}
      />)

  if (depth > 0) return <div>{content}</div>
  return (
    <nav
      className={cn("min-h-0 overflow-y-auto py-2", grow && "flex-1")}
      aria-label={ariaLabel}
      onDragOver={rootDropPath ? (event) => event.preventDefault() : undefined}
      onDrop={rootDropPath ? (event) => dropEntry(event, rootDropPath, onMove) : undefined}
    >
      {content}
    </nav>
  )
}

type RowActions = Pick<FileTreeProps, "onOpen" | "onToggleFavorite" | "onRename" | "onTrash" | "onMove" | "onSetLabel" | "onChooseIcon" | "onResetIcon" | "trashSupported" | "trashDisplayName">

function FileRow({ entry, active, favorite, depth, ...actions }: RowActions & { entry: WorkspaceEntry; active: boolean; favorite: boolean; depth: number }) {
  const color = finderLabelColor(entry.label)
  return (
    <EntryContextMenu entry={entry} favorite={favorite} {...actions}>
      <div className={cn(rowBase, active && "bg-sidebar-accent")} draggable onDragStart={(event) => startDrag(event, entry.path)}>
        {(active || entry.label > 0) && <span className="absolute inset-y-0 start-0 w-0.5" style={{ background: entry.label > 0 ? color : "var(--spine)" }} />}
        <button type="button" className={cn("flex min-w-0 flex-1 items-center gap-2.5 pe-3 text-left", active && "font-medium")} style={{ paddingInlineStart: 16 + depth * 16, color: entry.label > 0 ? color : undefined }} onClick={() => void actions.onOpen(entry.path)} onDoubleClick={(event) => { event.preventDefault(); actions.onRename(entry) }}>
          <FileText className={cn("size-3 shrink-0", entry.label === 0 && (active ? "text-spine" : "text-muted-foreground"))} />
          <span className="truncate" title={entry.name}>{entry.name.replace(/\.(md|markdown)$/i, "")}</span>
          {favorite && <Star className="ms-auto size-3 shrink-0 fill-current" />}
        </button>
      </div>
    </EntryContextMenu>
  )
}

const MemoFileRow = memo(FileRow)

function Directory({ entry, activePath, favoritePaths, depth, collapsed, ...actions }: FileTreeProps & { entry: WorkspaceEntry; depth: number }) {
  const [open, setOpen] = useState(!collapsed)
  const [dropActive, setDropActive] = useState(false)
  const favorite = favoritePaths.has(entry.path)
  const color = finderLabelColor(entry.label)
  return (
    <div>
      <EntryContextMenu entry={entry} favorite={favorite} {...actions}>
        <div className={cn(rowBase, dropActive && "bg-sidebar-accent ring-1 ring-inset ring-spine/50")} draggable onDragStart={(event) => startDrag(event, entry.path)} onDragOver={(event) => { event.preventDefault(); event.stopPropagation(); setDropActive(true) }} onDragLeave={() => setDropActive(false)} onDrop={(event) => { setDropActive(false); dropEntry(event, entry.path, actions.onMove) }}>
          {entry.label > 0 && <span className="absolute inset-y-0 start-0 w-0.5" style={{ background: color }} />}
          <button type="button" aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 pe-3 text-left" style={{ paddingInlineStart: 10 + depth * 16, color: entry.label > 0 ? color : undefined }} onClick={() => setOpen((value) => !value)} onDoubleClick={(event) => { event.preventDefault(); actions.onRename(entry) }}>
            <ChevronRight className={cn("size-3 shrink-0 transition-transform duration-150", open && "rotate-90")} />
            <Folder className={cn("size-3 shrink-0", entry.label === 0 && "text-muted-foreground")} />
            <span className="truncate" title={entry.name}>{entry.name}</span>
            {favorite && <Star className="ms-auto size-3 shrink-0 fill-current" />}
          </button>
        </div>
      </EntryContextMenu>
      {open && entry.children && <FileTree {...actions} entries={entry.children} activePath={activePath} favoritePaths={favoritePaths} depth={depth + 1} collapsed={collapsed} />}
    </div>
  )
}

function EntryContextMenu({ entry, favorite, children, ...actions }: RowActions & { entry: WorkspaceEntry; favorite: boolean; children: React.ReactNode }) {
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<div />}>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onClick={() => actions.onToggleFavorite(entry.path)}>{favorite ? <StarOff /> : <Star />}{favorite ? "Remove from Favorites" : "Add to Favorites"}</ContextMenuItem>
        <ContextMenuSub>
          <ContextMenuSubTrigger><Tag />Assign Color</ContextMenuSubTrigger>
          <ContextMenuSubContent>
            {finderLabels.map((label) => <ContextMenuItem key={label.value} onClick={() => actions.onSetLabel(entry.path, label.value)}><span className="size-2.5 border" style={{ background: label.color }} />{label.name}</ContextMenuItem>)}
          </ContextMenuSubContent>
        </ContextMenuSub>
        {entry.isDir && (
          <>
            <ContextMenuItem onClick={() => actions.onChooseIcon(entry.path)}><FileImage />Set Finder Icon…</ContextMenuItem>
            <ContextMenuItem onClick={() => actions.onResetIcon(entry.path)}><RotateCcw />Reset Finder Icon</ContextMenuItem>
          </>
        )}
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => actions.onRename(entry)}><Pencil />Rename…</ContextMenuItem>
        {actions.trashSupported && <ContextMenuItem variant="destructive" onClick={() => actions.onTrash(entry)}><Trash2 />Move to {actions.trashDisplayName}…</ContextMenuItem>}
      </ContextMenuContent>
    </ContextMenu>
  )
}

function startDrag(event: React.DragEvent, path: string) {
  event.dataTransfer.effectAllowed = "move"
  event.dataTransfer.setData("application/x-mdwn-path", path)
}

function dropEntry(event: React.DragEvent, target: string, onMove: (path: string, targetFolder: string) => Promise<void>) {
  event.preventDefault()
  event.stopPropagation()
  const path = event.dataTransfer.getData("application/x-mdwn-path")
  // The workspace action records its user-facing refusal before rejecting.
  // Contain that rejection at the fire-and-forget DOM event boundary.
  if (path && path !== target) void onMove(path, target).catch(() => {})
}
