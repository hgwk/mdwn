import { ChevronDown, Star } from "lucide-react"
import { memo, useCallback, useEffect, useRef, useState } from "react"

import { ChangedMark } from "@/components/changed-mark"
import { EntryContextMenu } from "@/components/tree-row-menu"
import { returnFocusToRenamedRow, useFocusRowAfterRenaming, useTreeTabStop } from "@/components/tree-row-focus"
import { TreeRowIcon } from "@/components/tree-row-icon"
import { TreeRowName } from "@/components/tree-row-name"
import type { RowActions } from "@/components/tree-row-actions"
import { finderLabelColor, rowMarks } from "@/lib/finder-label"
import { cn } from "@/lib/utils"
import type { WorkspaceEntry } from "@/types"
import { carriesARow, couldHold, dropEntry, endDrag, startDrag } from "@/lib/tree-drag"
import { moveTreeLevel, onFileKeyDown, onRowKeyDown } from "@/components/tree-row-keys"
import { defaultSidebarWidth, indentDepth, indentStep, nameOffset, nestingGuides, rowInset } from "@/components/tree-row-geometry"
import { useChangedDocuments } from "@/lib/changed-documents"
import { useCollapseAll } from "@/lib/collapse-folders"
import { t } from "@/lib/i18n"

interface FileTreeProps {
  entries: WorkspaceEntry[]
  activePath: string | null
  favoritePaths: ReadonlySet<string>
  onOpen: (path: string) => Promise<void>
  onToggleFavorite: (path: string) => void
  onRename: (entry: WorkspaceEntry) => void
  onRenameTo: (entry: WorkspaceEntry, name: string) => Promise<void>
  onTrash: (entry: WorkspaceEntry) => void
  onMoveRequest: (entry: WorkspaceEntry) => void
  onMove: (path: string, targetFolder: string, sourceIdentity: string, targetIdentity: string) => Promise<void>
  onSetLabel: (path: string, label: number, expectedIdentity: string) => void
  onSetIcon: (path: string, icon: string, expectedIdentity: string) => Promise<void>
  onResetIcon: (path: string, expectedIdentity: string) => void
  trashSupported: boolean
  trashDisplayName: string
  sidebarWidth?: number
  rootDropPath?: string
  rootDropIdentity?: string
  ariaLabel?: string
  grow?: boolean
  depth?: number
  /** Whether this tree reveals the folders around the open document. Favorites is
      a list of shortcuts rather than of locations, so it does not - and starring
      one folder used to double the sidebar, 2002 rows becoming 4003 in the running
      app, because this section drew the starred folder's whole subtree.

      Folders start closed in both. Every one of them used to open itself, so a
      workspace arrived as one long list with nothing folded: nine folders, and
      twenty-six rows with not one of them closed. A folder is a way of not
      looking at what is inside it. */
  collapsed?: boolean
  /** The one row that carries tabIndex 0. Every row used to be its own tab stop:
      measured in the running app as 62 of the window's 68 for 61 documents, so a
      real workspace puts thousands of stops between the sidebar and the editor.
      The tab strip already solves this the same way. */
  tabbablePath?: string
  /** Where the reader goes when this tree runs out of rows. Only the documents
      tree supplies one; the favourites tree emptying is the reader unstarring
      the last favourite, which is not the same as losing the row they stood on. */
  emptyFocus?: () => HTMLElement | null
}

const rowBase = "group relative flex h-8 w-full items-center transition-colors focus-within:z-10 hover:bg-sidebar-accent"
/** Rows out of sight are not drawn, but for the one Tab reaches: in a window
    behind others, WebKit left it blank when it was made with the focus and then
    lost it, as when an agent opens a document in another folder. */
const unseenRow = "[contain-intrinsic-size:auto_32px] [content-visibility:auto]"

export function FileTree(props: FileTreeProps) {
  const { entries, depth = 0, grow = false, ariaLabel, rootDropPath, rootDropIdentity = "", onMove } = props
  const sidebarWidth = props.sidebarWidth ?? defaultSidebarWidth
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
    onRenameTo: props.onRenameTo,
    onTrash: props.onTrash,
    onMoveRequest: props.onMoveRequest,
    onMove: props.onMove,
    onSetLabel: props.onSetLabel,
    onSetIcon: props.onSetIcon,
    onResetIcon: props.onResetIcon,
    trashSupported: props.trashSupported,
    trashDisplayName: props.trashDisplayName,
  }
  const changed = useChangedDocuments().rows
  const treeRef = useTreeTabStop(tabbablePath, props.emptyFocus)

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
        changed={changed.has(entry.path)}
        sidebarWidth={sidebarWidth}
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
      ref={treeRef}
      role="tree"
      className={cn("min-h-0 overflow-y-auto py-2", grow && "flex-1")}
      aria-label={ariaLabel}
      onDragOver={rootDropPath ? (event) => { if (carriesARow(event)) event.preventDefault() } : undefined}
      onDrop={rootDropPath ? (event) => dropEntry(event, rootDropPath, rootDropIdentity, onMove) : undefined}
    >
      {content}
    </nav>
  )
}

function containsPath(entries: WorkspaceEntry[], path: string): boolean {
  return entries.some((entry) => entry.path === path || (entry.children ? containsPath(entry.children, path) : false))
}

function firstPath(entries: WorkspaceEntry[]): string | undefined {
  return entries[0]?.path
}

function FileRow({ entry, active, favorite, changed, tabbable, depth, sidebarWidth, ...actions }: RowActions & { entry: WorkspaceEntry; active: boolean; favorite: boolean; changed: boolean; tabbable: boolean; depth: number; sidebarWidth: number }) {
  const color = finderLabelColor(entry.label)
  const [renaming, setRenaming] = useState(false)
  const row = useFocusRowAfterRenaming(renaming)
  return (
    <EntryContextMenu entry={entry} favorite={favorite} {...actions}>
      {/* A document is not a container, so it declines - and has to say so
          rather than say nothing. With no handlers here a drop aimed at this row
          reached the tree's own, and the workspace root took it: measured in the
          app, a document dropped onto another one three folders down arrived at
          the top level, silently. Not preventing default on dragover is what
          declines the offer; stopping the event is what keeps the root out of a
          gesture pointed somewhere else. */}
      <div ref={row} style={nestingGuides(depth, sidebarWidth)} className={cn(rowBase, !tabbable && unseenRow, active && "bg-sidebar-accent")} draggable={!renaming} onDragStart={(event) => startDrag(event, entry.path, entry.identity)} onDragEnd={endDrag} onDragOver={(event) => { if (carriesARow(event)) event.stopPropagation() }} onDrop={(event) => { if (carriesARow(event)) event.stopPropagation() }}>
        {(active || entry.label > 0) && <span className="absolute inset-y-0 start-0 w-0.5" style={{ background: entry.label > 0 ? color : "var(--spine)" }} />}
        {renaming ? <TreeRowName name={entry.name} depth={depth} onCommit={async (next) => { await actions.onRenameTo(entry, next); returnFocusToRenamedRow(entry.identity ?? ""); setRenaming(false) }} onCancel={() => setRenaming(false)} /> : <button type="button" role="treeitem" aria-level={depth + 1} aria-selected={active} data-tree-row data-tree-row-path={entry.path} data-tree-row-identity={entry.identity} tabIndex={tabbable ? 0 : -1} onKeyDown={(event) => onFileKeyDown(event, !active, () => setRenaming(true))} className={cn("flex min-w-0 flex-1 items-center gap-2.5 pe-3 text-left", active && "font-medium")} style={{ paddingInlineStart: nameOffset(depth, sidebarWidth) }} onClick={() => void actions.onOpen(entry.path)} onDoubleClick={(event) => { event.preventDefault(); setRenaming(true) }}>
          <span className="truncate" title={entry.name}>{entry.name.replace(/\.(md|markdown)$/i, "")}</span>
          <span className="sr-only">{rowMarks(favorite, entry.label, changed ? t("changed outside MDWN") : "")}</span>
          {changed && <ChangedMark className="ms-auto" />}
          {favorite && <Star className={cn("size-3 shrink-0 fill-current", !changed && "ms-auto")} />}
        </button>}
      </div>
    </EntryContextMenu>
  )
}

const MemoFileRow = memo(FileRow)

function Directory({ entry, activePath, favoritePaths, depth, collapsed, tabbablePath, ...actions }: FileTreeProps & { entry: WorkspaceEntry; depth: number }) {
  const sidebarWidth = actions.sidebarWidth ?? defaultSidebarWidth
  // Already open when this folder is mounted holding the open document. The
  // effect below reveals a folder when the reader opens a document elsewhere,
  // but it cannot do the mounting case: a closed folder draws no children, so
  // each level opened itself, mounted the next, and waited for it to do the
  // same - one render per level, and React stops a chain of updates from an
  // effect at fifty. Measured in the running app, following a link to a document
  // 60 folders down: the whole app unmounted with "Maximum update depth
  // exceeded", a blank window with every open document gone. Deciding it here
  // settles the whole chain in one pass.
  const [open, setOpen] = useState(
    () => !collapsed && Boolean(activePath) && containsPath(entry.children ?? [], activePath!),
  )
  useCollapseAll(useCallback(() => setOpen(false), []))
  const [renaming, setRenaming] = useState(false)
  // Set Icon from the menu opens the field on this row rather than a dialog, so
  // the row it belongs to is the one that owns the state.
  const [pickingIcon, setPickingIcon] = useState(false)
  const [dropActive, setDropActive] = useState(false)
  const favorite = favoritePaths.has(entry.path)
  // Open, it shows the rows themselves.
  const hidesChanged = useChangedDocuments().rows.has(entry.path) && !open
  const color = finderLabelColor(entry.label)
  const holdsTabStop = tabbablePath === entry.path || (!open && Boolean(tabbablePath) && containsPath(entry.children ?? [], tabbablePath!))
  // The folders between the workspace and the open document. Nothing said which
  // ones those were, so a reader three levels down could not tell the folder they
  // were in from the ones beside it.
  const holdsActive = Boolean(activePath) && containsPath(entry.children ?? [], activePath!)
  const row = useFocusRowAfterRenaming(renaming || pickingIcon)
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
    onRowKeyDown(event, () => setRenaming(true))
  }
  return (
    <div>
      <EntryContextMenu entry={entry} favorite={favorite} {...actions} onSetIconRequest={() => setPickingIcon(true)}>
        <div ref={row} style={nestingGuides(depth, sidebarWidth)} className={cn(rowBase, !holdsTabStop && unseenRow, dropActive && "bg-sidebar-accent ring-1 ring-inset ring-spine/50")} draggable={!renaming} onDragStart={(event) => startDrag(event, entry.path, entry.identity)} onDragEnd={endDrag} onDragOver={(event) => { if (!carriesARow(event) || !couldHold(entry.path)) return; event.preventDefault(); event.stopPropagation(); setDropActive(true) }} onDragLeave={() => setDropActive(false)} onDrop={(event) => { setDropActive(false); if (!couldHold(entry.path)) return; dropEntry(event, entry.path, entry.identity ?? "", actions.onMove) }}>
          {entry.label > 0 && <span className="absolute inset-y-0 start-0 w-0.5" style={{ background: color }} />}
          {pickingIcon ? <TreeRowIcon name={entry.name} depth={depth} onCommit={async (icon) => { await actions.onSetIcon(entry.path, icon, entry.identity ?? ""); returnFocusToRenamedRow(entry.identity ?? ""); setPickingIcon(false) }} onCancel={() => { returnFocusToRenamedRow(entry.identity ?? ""); setPickingIcon(false) }} /> : renaming ? <TreeRowName name={entry.name} depth={depth} onCommit={async (next) => { await actions.onRenameTo(entry, next); returnFocusToRenamedRow(entry.identity ?? ""); setRenaming(false) }} onCancel={() => setRenaming(false)} /> : <button type="button" role="treeitem" aria-level={depth + 1} aria-selected={false} aria-expanded={open} data-tree-row data-tree-row-path={entry.path} data-tree-row-identity={entry.identity} tabIndex={holdsTabStop ? 0 : -1} onKeyDown={handleKeyDown} className={cn("flex min-w-0 flex-1 items-center gap-2 pe-3 text-left", holdsActive && "font-medium")} style={{ paddingInlineStart: rowInset + indentDepth(depth, sidebarWidth) * indentStep }} onClick={() => setOpen((value) => !value)} onDoubleClick={(event) => { event.preventDefault(); setRenaming(true) }}>
            <ChevronDown className={cn("size-3 shrink-0 text-muted-foreground transition-transform duration-150", open && "rotate-180")} />
            <span className="truncate" title={entry.name}>{entry.name}</span>
            <span className="sr-only">{rowMarks(favorite, entry.label, hidesChanged ? t("holds documents changed outside MDWN") : "")}</span>
            {hidesChanged && <ChangedMark className="ms-auto" />}
            {favorite && <Star className={cn("size-3 shrink-0 fill-current", !hidesChanged && "ms-auto")} />}
          </button>}
        </div>
      </EntryContextMenu>
      {open && entry.children && <FileTree {...actions} entries={entry.children} activePath={activePath} favoritePaths={favoritePaths} depth={depth + 1} collapsed={collapsed} tabbablePath={tabbablePath} />}
    </div>
  )
}

