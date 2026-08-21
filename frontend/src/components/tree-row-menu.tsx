import type React from "react"

import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger, ContextMenuTrigger } from "@/components/ui/context-menu"
import { finderLabels } from "@/lib/finder-label"
import type { WorkspaceEntry } from "@/types"
import type { RowActions } from "@/components/tree-row-actions"

/** A row's own menu. Words rather than icons, apart from two marks that are the
    value itself: a colour swatch, and the character an icon would be set to. */
export function EntryContextMenu({ entry, favorite, children, ...actions }: RowActions & { entry: WorkspaceEntry; favorite: boolean; children: React.ReactNode }) {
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
            <ContextMenuItem onClick={() => actions.onSetIconRequest(entry)}>Set Icon…</ContextMenuItem>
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
