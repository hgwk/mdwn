import type React from "react"

import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuRadioGroup, ContextMenuRadioItem, ContextMenuSeparator, ContextMenuShortcut, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger, ContextMenuTrigger } from "@/components/ui/context-menu"
import { RevealEntry } from "../../wailsjs/go/main/App"
import { ClipboardSetText } from "../../wailsjs/runtime/runtime"
import { copyReference, sendReference } from "@/lib/copy-reference"
import { finderLabels } from "@/lib/finder-label"
import { isMac } from "@/lib/platform"
import type { WorkspaceEntry } from "@/types"
import type { RowActions } from "@/components/tree-row-actions"

/** Each system names its file manager. */
const revealLabel = isMac ? "Reveal in Finder" : /Win/.test(navigator.platform) ? "Show in Explorer" : "Show in File Manager"

/** A row's own menu. Words rather than icons, apart from two marks that are the
    value itself: a colour swatch, and the character an icon would be set to. */
export function EntryContextMenu({ entry, favorite, children, onSetIconRequest, ...actions }: RowActions & { entry: WorkspaceEntry; favorite: boolean; children: React.ReactNode; onSetIconRequest?: () => void }) {
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<div />}>{children}</ContextMenuTrigger>
      <ContextMenuContent aria-label={`Actions for ${entry.name}`}>
        <ContextMenuItem onClick={() => actions.onToggleFavorite(entry.path)}>{favorite ? "Remove from Favorites" : "Add to Favorites"}</ContextMenuItem>
        <ContextMenuSub>
          <ContextMenuSubTrigger>Assign Color</ContextMenuSubTrigger>
          <ContextMenuSubContent>
            {/* One colour at a time, so the choices are a radio set and the one
                already assigned says so. As plain items the menu that sets the
                colour was the one place that would not tell you what it was. */}
            <ContextMenuRadioGroup value={String(entry.label)} onValueChange={(value) => actions.onSetLabel(entry.path, Number(value), entry.identity ?? "")}>
              {finderLabels.map((label) => <ContextMenuRadioItem key={label.value} value={String(label.value)}><span className="size-2.5 border" style={{ background: label.color }} />{label.name}</ContextMenuRadioItem>)}
            </ContextMenuRadioGroup>
          </ContextMenuSubContent>
        </ContextMenuSub>
        {entry.isDir && onSetIconRequest && (
          <>
            {/* Opens the field on the row rather than a sheet over the window:
                the palette needs somewhere to type, not a dialog. */}
            <ContextMenuItem onClick={onSetIconRequest}>Set Icon…</ContextMenuItem>
            <ContextMenuItem onClick={() => actions.onResetIcon(entry.path, entry.identity ?? "")}>Reset Icon</ContextMenuItem>
          </>
        )}
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => void RevealEntry(entry.path).catch(() => undefined)}>{revealLabel}</ContextMenuItem>
        <ContextMenuItem onClick={() => void ClipboardSetText(entry.path)}>Copy Path</ContextMenuItem>
        <ContextMenuItem onClick={() => void ClipboardSetText(entry.relative.replace(/\\/g, "/"))}>Copy Relative Path</ContextMenuItem>
        <ContextMenuItem onClick={() => copyReference(entry.path)}>Copy Reference for Agent</ContextMenuItem>
        <ContextMenuItem onClick={() => sendReference(entry.path)}>Send Reference to Terminal…</ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => actions.onMoveRequest(entry)}>Move…</ContextMenuItem>
        <ContextMenuItem onClick={() => actions.onRename(entry)}>Rename…<ContextMenuShortcut>F2</ContextMenuShortcut></ContextMenuItem>
        {actions.trashSupported && <ContextMenuItem variant="destructive" onClick={() => actions.onTrash(entry)}>Move to {actions.trashDisplayName}…</ContextMenuItem>}
      </ContextMenuContent>
    </ContextMenu>
  )
}
