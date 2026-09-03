import { ChevronDown, Star } from "lucide-react"
import { memo, useEffect, useRef, useState } from "react"

import { EntryContextMenu } from "@/components/tree-row-menu"
import { focusEditorAfterOpeningFromRow, returnFocusToRenamedRow, useFocusRowAfterRenaming, useTreeTabStop } from "@/components/tree-row-focus"
import { TreeRowIcon } from "@/components/tree-row-icon"
import { TreeRowName } from "@/components/tree-row-name"
import type { RowActions } from "@/components/tree-row-actions"
import { finderLabelColor } from "@/lib/finder-label"
import { isSameOrDescendant } from "@/lib/remap-path"
import { cn } from "@/lib/utils"
import type { WorkspaceEntry } from "@/types"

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

/** A Finder label marks a row; it does not colour the words. The seven colours
    are deliberately the ones macOS uses and do not follow the palette, so that a
    red label here is the red the reader assigned in Finder - and as the colour of
    the name that made the name unreadable: measured in the running app in the
    light theme, a yellow-labelled document drew at 1.61 against the sidebar, and
    every one of the seven was under 4.5 there. Finder does not do this either. It
    puts a coloured mark beside the name and leaves the name alone, which is what
    the bar down the leading edge of the row already does.

    A row is its name. The tree drew a document icon on every file and a folder
    icon on every folder, so a sidebar of forty documents repeated the same two
    glyphs forty times and said nothing a reader could not already see from the
    name and the indent. What is left is the one mark that carries information:
    a folder's arrow, which points the way pressing it goes.

    The arrow sits in a gutter to the left of the text, so a folder's name and a
    document's name at the same depth start in the same place. */
const arrowGutter = 20
const rowInset = 10
const indentStep = 16

/** The sidebar is a fixed width, so an indent that keeps stepping right
    eventually eats the row it is indenting. Measured in the running app on a
    chain of sixteen folders: at level fourteen the name span was five pixels
    wide, at level fifteen it was zero, and that folder could not be opened
    because there was nothing left to press. Rows stop stepping once the name
    column reaches the floor below, so no row is ever a bare arrow. Depth past
    that point still reads from the guides and from the row above it. The floor
    is measured against the document offset, the larger of the two, so a folder
    and the documents inside it stop at the same place and stay aligned. */
const defaultSidebarWidth = 256
const nameFloor = 96
/** Measured against the width the sidebar actually has, not a constant. It was
    256 here, which is only the default: the sidebar is resizable and the width
    is remembered, so the clamp was wrong at both ends of the range. At the widest
    it stopped six levels early, in a sidebar widened to see deeper structure. At
    the narrowest it was worse - still allowing eight levels, which leaves 38
    pixels for the name, under this floor and back to the failure the clamp exists
    to prevent. */
const deepestIndent = (sidebarWidth: number) =>
  Math.max(0, Math.floor((sidebarWidth - nameFloor - arrowGutter - rowInset) / indentStep))
const indentDepth = (depth: number, sidebarWidth: number) =>
  Math.min(depth, deepestIndent(sidebarWidth))

const nameOffset = (depth: number, sidebarWidth: number) =>
  rowInset + arrowGutter + indentDepth(depth, sidebarWidth) * indentStep

/** One vertical rule per level of nesting, drawn on the row itself so a row three
    deep carries three of them and a top level row carries none. The indent alone
    said how deep a row was but not which folder it belonged to, and with the
    icons gone there was nothing else to read it from. Placed under the arrow of
    the folder each rule stands for, in the same ink as every other line here. */
function nestingGuides(depth: number, sidebarWidth: number) {
  const drawn = indentDepth(depth, sidebarWidth)
  if (drawn < 1) return undefined
  return {
    backgroundImage: `repeating-linear-gradient(to right, var(--border) 0 1px, transparent 1px ${indentStep}px)`,
    backgroundPosition: "15px 0",
    backgroundSize: `${drawn * indentStep}px 100%`,
    backgroundRepeat: "no-repeat",
  }
}

const rowBase = "group relative flex h-8 w-full items-center transition-colors [contain-intrinsic-size:auto_32px] [content-visibility:auto] focus-within:z-10 hover:bg-sidebar-accent"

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

function onFileKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, opens: boolean) {
  // Enter and Space open the document, and a reader who opened it by keyboard
  // wants to be in it - which the arriving editor otherwise refuses, because it
  // will not take the focus off whatever holds it.
  //
  // Not for the row already in front of them: no editor is built, so nothing
  // consumes the word given here and it waits for whichever pane mounts next -
  // a view switch, minutes later - and lets that one take the focus off the
  // control that asked for it. Said only when a document is actually opening.
  if (opens && (event.key === "Enter" || event.key === " ")) focusEditorAfterOpeningFromRow()
  if (event.key === "ArrowLeft" && moveTreeLevel(event.currentTarget, "parent")) {
    event.preventDefault()
    return
  }
  onRowKeyDown(event)
}

function FileRow({ entry, active, favorite, tabbable, depth, sidebarWidth, ...actions }: RowActions & { entry: WorkspaceEntry; active: boolean; favorite: boolean; tabbable: boolean; depth: number; sidebarWidth: number }) {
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
      <div ref={row} style={nestingGuides(depth, sidebarWidth)} className={cn(rowBase, active && "bg-sidebar-accent")} draggable={!renaming} onDragStart={(event) => startDrag(event, entry.path, entry.identity)} onDragEnd={endDrag} onDragOver={(event) => { if (carriesARow(event)) event.stopPropagation() }} onDrop={(event) => { if (carriesARow(event)) event.stopPropagation() }}>
        {(active || entry.label > 0) && <span className="absolute inset-y-0 start-0 w-0.5" style={{ background: entry.label > 0 ? color : "var(--spine)" }} />}
        {renaming ? <TreeRowName name={entry.name} depth={depth} onCommit={async (next) => { await actions.onRenameTo(entry, next); returnFocusToRenamedRow(entry.identity ?? ""); setRenaming(false) }} onCancel={() => setRenaming(false)} /> : <button type="button" role="treeitem" aria-level={depth + 1} aria-selected={active} data-tree-row data-tree-row-path={entry.path} data-tree-row-identity={entry.identity} tabIndex={tabbable ? 0 : -1} onKeyDown={(event) => onFileKeyDown(event, !active)} className={cn("flex min-w-0 flex-1 items-center gap-2.5 pe-3 text-left", active && "font-medium")} style={{ paddingInlineStart: nameOffset(depth, sidebarWidth) }} onClick={() => void actions.onOpen(entry.path)} onDoubleClick={(event) => { event.preventDefault(); setRenaming(true) }}>
          <span className="truncate" title={entry.name}>{entry.name.replace(/\.(md|markdown)$/i, "")}</span>
          {favorite && <Star className="ms-auto size-3 shrink-0 fill-current" />}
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
  const [renaming, setRenaming] = useState(false)
  // Set Icon from the menu opens the field on this row rather than a dialog, so
  // the row it belongs to is the one that owns the state.
  const [pickingIcon, setPickingIcon] = useState(false)
  const [dropActive, setDropActive] = useState(false)
  const favorite = favoritePaths.has(entry.path)
  const color = finderLabelColor(entry.label)
  const ownsHiddenTabStop = !open && Boolean(tabbablePath) && containsPath(entry.children ?? [], tabbablePath!)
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
    onRowKeyDown(event)
  }
  return (
    <div>
      <EntryContextMenu entry={entry} favorite={favorite} {...actions} onSetIconRequest={() => setPickingIcon(true)}>
        <div ref={row} style={nestingGuides(depth, sidebarWidth)} className={cn(rowBase, dropActive && "bg-sidebar-accent ring-1 ring-inset ring-spine/50")} draggable={!renaming} onDragStart={(event) => startDrag(event, entry.path, entry.identity)} onDragEnd={endDrag} onDragOver={(event) => { if (!carriesARow(event) || !couldHold(entry.path)) return; event.preventDefault(); event.stopPropagation(); setDropActive(true) }} onDragLeave={() => setDropActive(false)} onDrop={(event) => { setDropActive(false); if (!couldHold(entry.path)) return; dropEntry(event, entry.path, entry.identity ?? "", actions.onMove) }}>
          {entry.label > 0 && <span className="absolute inset-y-0 start-0 w-0.5" style={{ background: color }} />}
          {pickingIcon ? <TreeRowIcon name={entry.name} depth={depth} onCommit={async (icon) => { await actions.onSetIcon(entry.path, icon, entry.identity ?? ""); returnFocusToRenamedRow(entry.identity ?? ""); setPickingIcon(false) }} onCancel={() => { returnFocusToRenamedRow(entry.identity ?? ""); setPickingIcon(false) }} /> : renaming ? <TreeRowName name={entry.name} depth={depth} onCommit={async (next) => { await actions.onRenameTo(entry, next); returnFocusToRenamedRow(entry.identity ?? ""); setRenaming(false) }} onCancel={() => setRenaming(false)} /> : <button type="button" role="treeitem" aria-level={depth + 1} aria-selected={false} aria-expanded={open} data-tree-row data-tree-row-path={entry.path} data-tree-row-identity={entry.identity} tabIndex={tabbablePath === entry.path || ownsHiddenTabStop ? 0 : -1} onKeyDown={handleKeyDown} className={cn("flex min-w-0 flex-1 items-center gap-2 pe-3 text-left", holdsActive && "font-medium")} style={{ paddingInlineStart: rowInset + indentDepth(depth, sidebarWidth) * indentStep }} onClick={() => setOpen((value) => !value)} onDoubleClick={(event) => { event.preventDefault(); setRenaming(true) }}>
            <ChevronDown className={cn("size-3 shrink-0 text-muted-foreground transition-transform duration-150", open && "rotate-180")} />
            <span className="truncate" title={entry.name}>{entry.name}</span>
            {favorite && <Star className="ms-auto size-3 shrink-0 fill-current" />}
          </button>}
        </div>
      </EntryContextMenu>
      {open && entry.children && <FileTree {...actions} entries={entry.children} activePath={activePath} favoritePaths={favoritePaths} depth={depth + 1} collapsed={collapsed} tabbablePath={tabbablePath} />}
    </div>
  )
}


const dragPathType = "application/x-mdwn-path"
const dragIdentityType = "application/x-mdwn-identity"

/** Whether this drag is a row from this tree.

    A drop target that calls preventDefault says "I will take that", and the
    folder rows said it to anything: a file dragged in from Finder, a selection
    of text, an empty drag. The row lit up, the reader let go, and nothing
    happened - the drop has always ignored what it does not recognise, so the
    offer was the only thing that was wrong, which is the kind of wrong that
    makes an app feel broken rather than act broken.

    Asked by type. During dragover a browser exposes the payload's types and
    withholds its values, which is the whole reason the drag carries a type of
    its own. */
function carriesARow(event: React.DragEvent): boolean {
  return [...event.dataTransfer.types].includes(dragPathType)
}

/** What this tree is dragging, while it is dragging it.

    A folder cannot go inside itself or inside anything it contains, and the
    backend refuses both by name - but refusing happens after the drop, by which
    time the row has lit up and the reader has let go. To decline instead, the
    row has to know what is coming, and the payload will not say: a browser
    withholds a drag's values until the drop, which is why the offer is asked by
    type. The tree knows anyway, because it started the drag.

    Outside React because it changes during a gesture that must not re-render
    the rows under the pointer, and cleared when the gesture ends so the next
    drag is not judged against a folder nobody is dragging. */
let draggingPath: string | null = null

function endDrag() {
  draggingPath = null
}

/** Whether this folder could hold what is being dragged: false for the folder
    itself and for everything inside it. */
function couldHold(target: string): boolean {
  return draggingPath === null || !isSameOrDescendant(target, draggingPath)
}

function startDrag(event: React.DragEvent, path: string, identity?: string) {
  draggingPath = path
  event.dataTransfer.effectAllowed = "move"
  event.dataTransfer.setData(dragPathType, path)
  event.dataTransfer.setData(dragIdentityType, identity ?? "")
}

function dropEntry(event: React.DragEvent, target: string, targetIdentity: string, onMove: FileTreeProps["onMove"]) {
  event.preventDefault()
  event.stopPropagation()
  const path = event.dataTransfer.getData(dragPathType)
  const sourceIdentity = event.dataTransfer.getData(dragIdentityType)
  // The workspace action records its user-facing refusal before rejecting.
  // Contain that rejection at the fire-and-forget DOM event boundary.
  if (path && path !== target) void onMove(path, target, sourceIdentity, targetIdentity).catch(() => {})
}
