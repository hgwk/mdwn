import type React from "react"

import { ClipboardSetText } from "../../wailsjs/runtime/runtime"
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu"
import { copyReference, sendReference } from "@/lib/copy-reference"

interface TabMenuProps {
  label: string
  path: string
  paths: readonly string[]
  onClose: (...paths: string[]) => void | Promise<unknown>
  onMove: (path: string, slot: number) => void
  children: React.ReactNode
}

/** A tab's own menu: copy where its document is, move it along the strip, and as Obsidian's, close it, the others, the ones to its
    right, or all of them. Several go together, so those that cannot be saved are
    asked about once. */
export function TabMenu({ label, path, paths, onClose, onMove, children }: TabMenuProps) {
  const index = paths.indexOf(path)
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<div className="contents" />}>{children}</ContextMenuTrigger>
      <ContextMenuContent aria-label={`Actions for ${label}`}>
        <ContextMenuItem onClick={() => void ClipboardSetText(path)}>Copy Path</ContextMenuItem>
        <ContextMenuItem onClick={() => copyReference(path)}>Copy Reference for Agent</ContextMenuItem>
        <ContextMenuItem onClick={() => sendReference(path)}>Send Reference to Terminal…</ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem disabled={index === 0} onClick={() => onMove(path, index - 1)}>Move Left</ContextMenuItem>
        <ContextMenuItem disabled={index === paths.length - 1} onClick={() => onMove(path, index + 2)}>Move Right</ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => void onClose(path)}>Close</ContextMenuItem>
        <ContextMenuItem disabled={paths.length < 2} onClick={() => void onClose(...paths.filter((each) => each !== path))}>Close Others</ContextMenuItem>
        <ContextMenuItem disabled={index === paths.length - 1} onClick={() => void onClose(...paths.slice(index + 1))}>Close Tabs to the Right</ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => void onClose(...paths)}>Close All</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
