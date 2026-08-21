import { ChevronRight, FileText, Folder, Star } from "lucide-react"
import { memo, useEffect, useState } from "react"

import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger, ContextMenuTrigger } from "@/components/ui/context-menu"
import { finderLabelColor, finderLabels } from "@/lib/finder-label"
import { folderIcons } from "@/lib/folder-icon"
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
  onMoveRequest: (entry: WorkspaceEntry) => void
  onMove: (path: string, targetFolder: string, sourceIdentity: string, targetIdentity: string) => Promise<void>
  onSetLabel: (path: string, label: number, expectedIdentity: string) => void
  onSetIcon: (path: string, icon: string, expectedIdentity: string) => void
  onResetIcon: (path: string, expectedIdentity: string) => void
  trashSupported: boolean
  trashDisplayName: string
  rootDropPath?: string
  rootDropIdentity?: string
  ariaLabel?: string
  grow?: boolean
  depth?: number
  /** Starring one folder doubled the sidebar - 2002 rows became 4003 in the
      running app - because this section drew the starred folder's whole subtree
      while the workspace tree below already had it expanded. Collapsed costs no
      capability: the folder is still there to open. */
  collapsed?: boolean
  /** The one row that carries tabIndex 0. Every row used to be its own tab stop:
      measured in the running app as 62 of the window's 68 for 61 documents, so a
      real workspace puts thousands of stops between the sidebar and the editor.
      The tab strip already solves this the same way. */
  tabbablePath?: string
}

const rowBase = "group relative flex h-8 w-full items-center transition-colors [contain-intrinsic-size:auto_32px] [content-visibility:auto] focus-within:z-10 hover:bg-sidebar-accent"

export function FileTree(props: FileTreeProps) {
  const { entries, depth = 0, grow = false, ariaLabel, rootDropPath, rootDropIdentity = "", onMove } = props
  // Resolved once at the root and handed down, so every level agrees on which
  // single row Tab can reach.
  const tabbablePath = depth > 0
    ? props.tabbablePath
    : (props.activePath && containsPath(entries, props.activePath) ? props.activePath : firstPath(entries))
  // Spreading every prop onto a row handed it activePath, so changing the
  // selection re-rendered the whole tree - two thirds of a second in a five
  // thousand document workspace. A row is given only what it draws, and
  // memoised, so a selection change touches the two rows that changed.
  const actions: RowActions = {
    onOpen: props.onOpen,
    onToggleFavorite: props.onToggleFavorite,
    onRename: props.onRename,
    onTrash: props.onTrash,
    onMoveRequest: props.onMoveRequest,
    onMove: props.onMove,
    onSetLabel: props.onSetLabel,
    onSetIcon: props.onSetIcon,
    onResetIcon: props.onResetIcon,
    trashSupported: props.trashSupported,
    trashDisplayName: props.trashDisplayName,
  }
  const content = entries.map((entry) => entry.isDir
    /* Keyed on the folder rather than on where it currently sits. Whether a
       folder is open is state held by its row, so it lives exactly as long as the
       row does, and keyed on the path a rename replaced the row for the folder
       and for every folder under it: measured in the app, a collapsed "notes"
       three levels down sprang open when its grandparent was renamed, and so did
       the whole subtree. The same key was wrong in the other direction too - a
       different folder created at that name inherited the collapsed state. A
       folder's identity is its device and inode, which a rename does not change,
       and which no save rewrites: a save renames a new file into place beside the
       directory, never replacing the directory itself. */
    ? <Directory key={entry.identity || entry.path} entry={entry} {...props} tabbablePath={tabbablePath} depth={depth} />
    : <MemoFileRow
        key={entry.path}
        entry={entry}
        active={props.activePath === entry.path}
        favorite={props.favoritePaths.has(entry.path)}
        tabbable={tabbablePath === entry.path}
        depth={depth}
        {...actions}
      />)

  // A group, so a reader is told that these rows are inside the folder above
  // them. The indent says it to the eye and nothing said it to anyone else: read
  // in the running app, a folder and the document inside it were announced as
  // sibling buttons.
  if (depth > 0) return <div role="group">{content}</div>
  return (
    <nav
      // The keyboard here is already a tree's - one tab stop for the whole
      // sidebar, arrow keys between rows, Shift+F10 for a row's own menu - so
      // this says what it has been behaving as. The sidebar is inside a
      // complementary landmark either way.
      role="tree"
      className={cn("min-h-0 overflow-y-auto py-2", grow && "flex-1")}
      aria-label={ariaLabel}
      onDragOver={rootDropPath ? (event) => event.preventDefault() : undefined}
      onDrop={rootDropPath ? (event) => dropEntry(event, rootDropPath, rootDropIdentity, onMove) : undefined}
    >
      {content}
    </nav>
  )
}

type RowActions = Pick<FileTreeProps, "onOpen" | "onToggleFavorite" | "onRename" | "onTrash" | "onMoveRequest" | "onMove" | "onSetLabel" | "onSetIcon" | "onResetIcon" | "trashSupported" | "trashDisplayName">

function containsPath(entries: WorkspaceEntry[], path: string): boolean {
  return entries.some((entry) => entry.path === path || (entry.children ? containsPath(entry.children, path) : false))
}

function firstPath(entries: WorkspaceEntry[]): string | undefined {
  return entries[0]?.path
}

/** The rows are in visual order in the DOM, so the row after this one is simply
    the next tree row inside the same tree - including one revealed by an expanded
    folder, which is why this reads the DOM rather than the entry list. */
function moveRowFocus(from: HTMLElement, key: string): boolean {
  const rows = [...(from.closest("nav")?.querySelectorAll<HTMLElement>("[data-tree-row]") ?? [])]
  const index = rows.indexOf(from)
  if (index < 0) return false
  const next = key === "ArrowDown" ? Math.min(index + 1, rows.length - 1)
    : key === "ArrowUp" ? Math.max(index - 1, 0)
    : key === "Home" ? 0
    : key === "End" ? rows.length - 1
    : -1
  if (next < 0) return false
  rows.forEach((row) => { row.tabIndex = -1 })
  if (rows[next]) rows[next].tabIndex = 0
  rows[next]?.focus()
  return true
}

function moveTreeLevel(from: HTMLElement, direction: "child" | "parent"): boolean {
  const rows = [...(from.closest("nav")?.querySelectorAll<HTMLElement>("[data-tree-row]") ?? [])]
  const index = rows.indexOf(from)
  const level = Number(from.getAttribute("aria-level"))
  if (index < 0 || !Number.isFinite(level)) return false
  const target = direction === "child"
    ? rows[index + 1]?.getAttribute("aria-level") === String(level + 1) ? rows[index + 1] : undefined
    : rows.slice(0, index).reverse().find((row) => row.getAttribute("aria-level") === String(level - 1))
  if (!target) return false
  rows.forEach((row) => { row.tabIndex = -1 })
  target.tabIndex = 0
  target.focus()
  return true
}

/** The row menu holds the only way to favourite, colour, rename, move or trash
    an entry, and it opens on a contextmenu event. Nothing here bound a key for
    it, so it depended on the platform synthesising one: the Menu key does, and
    Apple keyboards have no Menu key, which left those five actions mouse-only on
    macOS. Shift+F10 is the convention, so it opens the same menu at the row. */
function openRowMenu(row: HTMLElement) {
  const target = row.closest("[draggable]") ?? row
  const box = target.getBoundingClientRect()
  target.dispatchEvent(new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    clientX: Math.round(box.left + 16),
    clientY: Math.round(box.bottom),
  }))
}

function onRowKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
  if ((event.key === "F10" && event.shiftKey) || event.key === "ContextMenu") {
    event.preventDefault()
    openRowMenu(event.currentTarget)
    return
  }
  if (moveRowFocus(event.currentTarget, event.key)) event.preventDefault()
}

function onFileKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
  if (event.key === "ArrowLeft" && moveTreeLevel(event.currentTarget, "parent")) {
    event.preventDefault()
    return
  }
  onRowKeyDown(event)
}

function FileRow({ entry, active, favorite, tabbable, depth, ...actions }: RowActions & { entry: WorkspaceEntry; active: boolean; favorite: boolean; tabbable: boolean; depth: number }) {
  const color = finderLabelColor(entry.label)
  return (
    <EntryContextMenu entry={entry} favorite={favorite} {...actions}>
      <div className={cn(rowBase, active && "bg-sidebar-accent")} draggable onDragStart={(event) => startDrag(event, entry.path, entry.identity)}>
        {(active || entry.label > 0) && <span className="absolute inset-y-0 start-0 w-0.5" style={{ background: entry.label > 0 ? color : "var(--spine)" }} />}
        <button type="button" role="treeitem" aria-level={depth + 1} aria-selected={active} data-tree-row tabIndex={tabbable ? 0 : -1} onKeyDown={onFileKeyDown} className={cn("flex min-w-0 flex-1 items-center gap-2.5 pe-3 text-left", active && "font-medium")} style={{ paddingInlineStart: 16 + depth * 16, color: entry.label > 0 ? color : undefined }} onClick={() => void actions.onOpen(entry.path)} onDoubleClick={(event) => { event.preventDefault(); actions.onRename(entry) }}>
          <FileText className={cn("size-3 shrink-0", entry.label === 0 && (active ? "text-spine" : "text-muted-foreground"))} />
          <span className="truncate" title={entry.name}>{entry.name.replace(/\.(md|markdown)$/i, "")}</span>
          {favorite && <Star className="ms-auto size-3 shrink-0 fill-current" />}
        </button>
      </div>
    </EntryContextMenu>
  )
}

const MemoFileRow = memo(FileRow)

function Directory({ entry, activePath, favoritePaths, depth, collapsed, tabbablePath, ...actions }: FileTreeProps & { entry: WorkspaceEntry; depth: number }) {
  const [open, setOpen] = useState(!collapsed)
  const [dropActive, setDropActive] = useState(false)
  const favorite = favoritePaths.has(entry.path)
  const color = finderLabelColor(entry.label)
  const ownsHiddenTabStop = !open && Boolean(tabbablePath) && containsPath(entry.children ?? [], tabbablePath!)
  // This tree says where the reader is, and a collapsed folder took that away:
  // measured in the app after moving a document into one, the footer read
  // "projects › alpha › root.md" and the tab read "root" while the tree drew no
  // row for it - no highlight, no spine, nothing. Revealed once rather than held
  // open, so a reader who closes it afterwards means it. Not in Favorites, the
  // only caller passing collapsed: its folders start closed so starring one does
  // not draw its subtree twice, and it lists shortcuts rather than locations.
  useEffect(() => {
    if (!collapsed && activePath && containsPath(entry.children ?? [], activePath)) setOpen(true)
    // Re-run for a new active document, not for a tree refresh. That lets the
    // reader close the folder around the current document without a new Entry
    // object immediately forcing it open again.
  }, [activePath, collapsed])
  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowRight") {
      event.preventDefault()
      if (!open) setOpen(true)
      else moveTreeLevel(event.currentTarget, "child")
      return
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault()
      if (open) setOpen(false)
      else moveTreeLevel(event.currentTarget, "parent")
      return
    }
    onRowKeyDown(event)
  }
  return (
    <div>
      <EntryContextMenu entry={entry} favorite={favorite} {...actions}>
        <div className={cn(rowBase, dropActive && "bg-sidebar-accent ring-1 ring-inset ring-spine/50")} draggable onDragStart={(event) => startDrag(event, entry.path, entry.identity)} onDragOver={(event) => { event.preventDefault(); event.stopPropagation(); setDropActive(true) }} onDragLeave={() => setDropActive(false)} onDrop={(event) => { setDropActive(false); dropEntry(event, entry.path, entry.identity ?? "", actions.onMove) }}>
          {entry.label > 0 && <span className="absolute inset-y-0 start-0 w-0.5" style={{ background: color }} />}
          <button type="button" role="treeitem" aria-level={depth + 1} aria-selected={false} aria-expanded={open} data-tree-row tabIndex={tabbablePath === entry.path || ownsHiddenTabStop ? 0 : -1} onKeyDown={handleKeyDown} className="flex min-w-0 flex-1 items-center gap-2 pe-3 text-left" style={{ paddingInlineStart: 10 + depth * 16, color: entry.label > 0 ? color : undefined }} onClick={() => setOpen((value) => !value)} onDoubleClick={(event) => { event.preventDefault(); actions.onRename(entry) }}>
            <ChevronRight className={cn("size-3 shrink-0 transition-transform duration-150", open && "rotate-90")} />
            <Folder className={cn("size-3 shrink-0", entry.label === 0 && "text-muted-foreground")} />
            <span className="truncate" title={entry.name}>{entry.name}</span>
            {favorite && <Star className="ms-auto size-3 shrink-0 fill-current" />}
          </button>
        </div>
      </EntryContextMenu>
      {open && entry.children && <FileTree {...actions} entries={entry.children} activePath={activePath} favoritePaths={favoritePaths} depth={depth + 1} collapsed={collapsed} tabbablePath={tabbablePath} />}
    </div>
  )
}

function EntryContextMenu({ entry, favorite, children, ...actions }: RowActions & { entry: WorkspaceEntry; favorite: boolean; children: React.ReactNode }) {
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<div />}>{children}</ContextMenuTrigger>
      <ContextMenuContent aria-label={`Actions for ${entry.name}`}>
        <ContextMenuItem onClick={() => actions.onToggleFavorite(entry.path)}>{favorite ? "Remove from Favorites" : "Add to Favorites"}</ContextMenuItem>
        <ContextMenuSub>
          <ContextMenuSubTrigger>Assign Color</ContextMenuSubTrigger>
          <ContextMenuSubContent>
            {finderLabels.map((label) => <ContextMenuItem key={label.value} onClick={() => actions.onSetLabel(entry.path, label.value, entry.identity ?? "")}><span className="size-2.5 border" style={{ background: label.color }} />{label.name}</ContextMenuItem>)}
          </ContextMenuSubContent>
        </ContextMenuSub>
        {entry.isDir && (
          <>
            {/* A submenu of characters, shaped like Assign Color above it: the
                mark is the value and the name says what it is for. A folder's
                icon used to mean finding an image file on disk. */}
            <ContextMenuSub>
              <ContextMenuSubTrigger>Set Icon</ContextMenuSubTrigger>
              <ContextMenuSubContent>
                {folderIcons.map((option) => <ContextMenuItem key={option.icon} onClick={() => actions.onSetIcon(entry.path, option.icon, entry.identity ?? "")}><span className="w-4 text-center">{option.icon}</span>{option.name}</ContextMenuItem>)}
              </ContextMenuSubContent>
            </ContextMenuSub>
            <ContextMenuItem onClick={() => actions.onResetIcon(entry.path, entry.identity ?? "")}>Reset Icon</ContextMenuItem>
          </>
        )}
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => actions.onMoveRequest(entry)}>Move…</ContextMenuItem>
        <ContextMenuItem onClick={() => actions.onRename(entry)}>Rename…</ContextMenuItem>
        {actions.trashSupported && <ContextMenuItem variant="destructive" onClick={() => actions.onTrash(entry)}>Move to {actions.trashDisplayName}…</ContextMenuItem>}
      </ContextMenuContent>
    </ContextMenu>
  )
}

function startDrag(event: React.DragEvent, path: string, identity?: string) {
  event.dataTransfer.effectAllowed = "move"
  event.dataTransfer.setData("application/x-mdwn-path", path)
  event.dataTransfer.setData("application/x-mdwn-identity", identity ?? "")
}

function dropEntry(event: React.DragEvent, target: string, targetIdentity: string, onMove: FileTreeProps["onMove"]) {
  event.preventDefault()
  event.stopPropagation()
  const path = event.dataTransfer.getData("application/x-mdwn-path")
  const sourceIdentity = event.dataTransfer.getData("application/x-mdwn-identity")
  // The workspace action records its user-facing refusal before rejecting.
  // Contain that rejection at the fire-and-forget DOM event boundary.
  if (path && path !== target) void onMove(path, target, sourceIdentity, targetIdentity).catch(() => {})
}
