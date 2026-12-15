import type React from "react"

import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu"

interface TabMenuProps {
  label: string
  path: string
  paths: readonly string[]
  onClose: (path: string) => void | Promise<unknown>
  children: React.ReactNode
}

/** A tab's own menu, as Obsidian's: close it, the others, the ones to its
    right, or all of them. One at a time, in order, so a document that cannot
    be saved still asks before it goes and the rest wait for the answer. */
export function TabMenu({ label, path, paths, onClose, children }: TabMenuProps) {
  const closeEach = async (closing: readonly string[]) => {
    for (const each of closing) await onClose(each)
  }
  const index = paths.indexOf(path)
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<div className="contents" />}>{children}</ContextMenuTrigger>
      <ContextMenuContent aria-label={`Actions for ${label}`}>
        <ContextMenuItem onClick={() => void onClose(path)}>Close</ContextMenuItem>
        <ContextMenuItem disabled={paths.length < 2} onClick={() => void closeEach(paths.filter((each) => each !== path))}>Close Others</ContextMenuItem>
        <ContextMenuItem disabled={index === paths.length - 1} onClick={() => void closeEach(paths.slice(index + 1))}>Close Tabs to the Right</ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => void closeEach(paths)}>Close All</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
