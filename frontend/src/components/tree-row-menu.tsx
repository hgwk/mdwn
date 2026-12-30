import type React from "react"

import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuRadioGroup, ContextMenuRadioItem, ContextMenuSeparator, ContextMenuShortcut, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger, ContextMenuTrigger } from "@/components/ui/context-menu"
import { RevealEntry } from "../../wailsjs/go/main/App"
import { ClipboardSetText } from "../../wailsjs/runtime/runtime"
import { copyReference, sendReference } from "@/lib/copy-reference"
import { finderLabels } from "@/lib/finder-label"
import { isMac } from "@/lib/platform"
import type { WorkspaceEntry } from "@/types"
import type { RowActions } from "@/components/tree-row-actions"
import { t } from "@/lib/i18n"

/** Each system names its file manager. */
const revealLabel = isMac ? t("Reveal in Finder") : /Win/.test(navigator.platform) ? t("Show in Explorer") : t("Show in File Manager")

/** A row's own menu. Words rather than icons, apart from two marks that are the
    value itself: a colour swatch, and the character an icon would be set to. */
export function EntryContextMenu({ entry, favorite, children, onSetIconRequest, ...actions }: RowActions & { entry: WorkspaceEntry; favorite: boolean; children: React.ReactNode; onSetIconRequest?: () => void }) {
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<div />}>{children}</ContextMenuTrigger>
      <ContextMenuContent aria-label={t("Actions for {name}", { name: entry.name })}>
        <ContextMenuItem onClick={() => actions.onToggleFavorite(entry.path)}>{favorite ? t("Remove from Favorites") : t("Add to Favorites")}</ContextMenuItem>
        <ContextMenuSub>
          <ContextMenuSubTrigger>{t("Assign Color")}</ContextMenuSubTrigger>
          <ContextMenuSubContent>
            {/* One colour at a time, so the choices are a radio set and the one
                already assigned says so. As plain items the menu that sets the
                colour was the one place that would not tell you what it was. */}
            <ContextMenuRadioGroup value={String(entry.label)} onValueChange={(value) => actions.onSetLabel(entry.path, Number(value), entry.identity ?? "")}>
              {finderLabels.map((label) => <ContextMenuRadioItem key={label.value} value={String(label.value)}><span className="size-2.5 border" style={{ background: label.color }} />{t(label.name)}</ContextMenuRadioItem>)}
            </ContextMenuRadioGroup>
          </ContextMenuSubContent>
        </ContextMenuSub>
        {entry.isDir && onSetIconRequest && (
          <>
            {/* Opens the field on the row rather than a sheet over the window:
                the palette needs somewhere to type, not a dialog. */}
            <ContextMenuItem onClick={onSetIconRequest}>{t("Set Icon…")}</ContextMenuItem>
            <ContextMenuItem onClick={() => actions.onResetIcon(entry.path, entry.identity ?? "")}>{t("Reset Icon")}</ContextMenuItem>
          </>
        )}
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => void RevealEntry(entry.path).catch(() => undefined)}>{revealLabel}</ContextMenuItem>
        <ContextMenuItem onClick={() => void ClipboardSetText(entry.path)}>{t("Copy Path")}</ContextMenuItem>
        <ContextMenuItem onClick={() => void ClipboardSetText(entry.relative.replace(/\\/g, "/"))}>{t("Copy Relative Path")}</ContextMenuItem>
        <ContextMenuItem onClick={() => copyReference(entry.path)}>{t("Copy Reference for Agent")}</ContextMenuItem>
        <ContextMenuItem onClick={() => sendReference(entry.path)}>{t("Send Reference to Terminal…")}</ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => actions.onMoveRequest(entry)}>{t("Move…")}</ContextMenuItem>
        <ContextMenuItem onClick={() => actions.onRename(entry)}>{t("Rename…")}<ContextMenuShortcut>F2</ContextMenuShortcut></ContextMenuItem>
        {actions.trashSupported && <ContextMenuItem variant="destructive" onClick={() => actions.onTrash(entry)}>{t("Move to {place}…", { place: actions.trashDisplayName })}</ContextMenuItem>}
      </ContextMenuContent>
    </ContextMenu>
  )
}
