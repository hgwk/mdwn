import { render } from "@testing-library/react"

import { WorkspaceSidebar } from "@/components/workspace-sidebar"
import type { WorkspaceEntry, WorkspaceSnapshot } from "@/types"

export const tree: WorkspaceEntry[] = [
  { name: "readme.md", path: "/w/readme.md", isDir: false, label: 0, identity: "readme-id" } as WorkspaceEntry,
  {
    name: "notes",
    path: "/w/notes",
    isDir: true,
    label: 0,
    identity: "notes-id",
    children: [{ name: "daily.md", path: "/w/notes/daily.md", isDir: false, label: 0, identity: "daily-id" } as WorkspaceEntry],
  } as WorkspaceEntry,
]

export const snapshot = { name: "ws", path: "/w", tree, identity: "workspace-id" } as WorkspaceSnapshot

/** The sidebar's footer sits inside the sidebar's own <aside>, and a <footer>
    with a sectioning ancestor has no contentinfo role in a browser - only
    testing-library resolves it as one, so getByRole("contentinfo") passed here
    for a reason the app does not share. Read in the running app: the element is
    there and the role is not. These tests read the element. */
export function summary(container: HTMLElement) {
  return container.querySelector("footer")?.textContent ?? ""
}

export function show(handlers: Partial<Parameters<typeof WorkspaceSidebar>[0]> = {}) {
  const props = {
    snapshot,
    activePath: null,
    themeMode: "system" as const,
    favoritePaths: new Set<string>(),
    width: 256,
    onOpenDocument: async () => {},
    onCycleTheme: () => {},
    onToggleFavorite: () => {},
    onRename: () => {},
    onRenameTo: async () => {},
    onTrash: () => {},
    onMoveRequest: () => {},
    onMove: async () => {},
    onSetLabel: () => {},
    onSetIcon: async () => {},
    onResetIcon: () => {},
    onNewDocument: () => {},
    onNewFolder: () => {},
    onOpenWorkspace: () => {},
    trashSupported: true,
    trashDisplayName: "Trash",
    onResizeStart: () => {},
    onResizeBy: () => {},
    onResizeReset: () => {},
    widthMaximum: 420,
    ...handlers,
  }
  return render(<WorkspaceSidebar {...props} />)
}
