import { BookOpenText, Code2, FolderOpen, FolderPlus, PanelLeftClose, PanelLeftOpen, Plus } from "lucide-react"
import { useCallback, useEffect, useMemo, useState } from "react"

import { ConsumeLaunchPath } from "../wailsjs/go/main/App"
import { EventsOn, WindowToggleMaximise } from "../wailsjs/runtime/runtime"

import { CreateDocumentDialog } from "@/components/create-document-dialog"
import { CreateFolderDialog } from "@/components/create-folder-dialog"
import { EmptyWorkspace } from "@/components/empty-workspace"
import { MarkdownEditor } from "@/components/markdown-editor"
import { SaveAlert } from "@/components/save-alert"
import { SaveIndicator } from "@/components/save-indicator"
import { ShortcutGuide } from "@/components/shortcut-guide"
import { RenameEntryDialog } from "@/components/rename-entry-dialog"
import { DOCUMENT_PANEL_ID, documentTabId, TabBar } from "@/components/tab-bar"
import { TrashEntryDialog } from "@/components/trash-entry-dialog"
import { UnsavedChangesDialog } from "@/components/unsaved-changes-dialog"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { WorkspaceSidebar } from "@/components/workspace-sidebar"
import { useTheme } from "@/hooks/use-theme"
import { useFavorites } from "@/hooks/use-favorites"
import { useEditorMode } from "@/hooks/use-editor-mode"
import { useCommandGuide } from "@/hooks/use-command-guide"
import { useSidebarWidth } from "@/hooks/use-sidebar-width"
import { useWorkspace } from "@/hooks/use-workspace"
import { useTrashSupport } from "@/hooks/use-trash-support"
import { trafficLightInset } from "@/lib/platform"
import type { WorkspaceEntry } from "@/types"

export function App() {
  const workspace = useWorkspace()
  const trashSupport = useTrashSupport()
  const { mode, cycleTheme } = useTheme()
  const favorites = useFavorites(workspace.snapshot?.path ?? null)
  const editorMode = useEditorMode()
  const commandGuideVisible = useCommandGuide()
  const sidebar = useSidebarWidth()
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [createOpen, setCreateOpen] = useState(false)
  const [createFolderOpen, setCreateFolderOpen] = useState(false)
  const [renamingEntry, setRenamingEntry] = useState<WorkspaceEntry | null>(null)
  const [trashingEntry, setTrashingEntry] = useState<WorkspaceEntry | null>(null)
  const activeDocument = useMemo(
    () => workspace.documents.find((document) => document.path === workspace.activePath),
    [workspace.activePath, workspace.documents],
  )

  useEffect(() => {
    const toggleOnHeaderDoubleClick = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element) || !target.closest(".drag-region")) return
      if (target.closest("button, input, a, [role='tab'], [role='separator']")) return
      WindowToggleMaximise()
    }
    window.addEventListener("dblclick", toggleOnHeaderDoubleClick)
    return () => window.removeEventListener("dblclick", toggleOnHeaderDoubleClick)
  }, [])

  useEffect(() => {
    const openPendingFile = async () => {
      const path = await ConsumeLaunchPath()
      if (path) await workspace.openFile(path)
    }
    const unsubscribeFileOpen = EventsOn("mdwn:file-open", () => void openPendingFile())
    const unsubscribeBeforeClose = EventsOn("mdwn:before-close", () => void workspace.quitApplication())
    void openPendingFile()
    return () => {
      unsubscribeFileOpen()
      unsubscribeBeforeClose()
    }
  }, [workspace.openFile, workspace.quitApplication])

  useEffect(() => {
    const runCommand = (command: string) => {
      switch (command) {
        case "new-document":
          setCreateOpen(true)
          break
        case "new-folder":
          setCreateFolderOpen(true)
          break
        case "open-folder":
          void workspace.openWorkspace()
          break
        case "save":
          if (activeDocument) void workspace.saveDocument(activeDocument.path)
          break
        case "duplicate-document":
          if (activeDocument) void workspace.duplicateDocument(activeDocument.path)
          break
        case "close-tab":
          if (activeDocument) workspace.closeDocument(activeDocument.path)
          break
        case "toggle-sidebar":
          setSidebarOpen((current) => !current)
          break
      }
    }
    const unsubscribe = EventsOn("mdwn:command", runCommand)
    // Six of these keys are also accelerators on the native menu (menu.go),
    // which reaches runCommand through the mdwn:command event. That is not a
    // double-fire: NSApplication offers a key-down to the main menu first, and
    // only forwards it down the responder chain when no item claims it, so the
    // webview never sees Cmd+S while the menu owns it. Toggle sidebar and
    // toggle source have no menu item, which is why they are only here.
    //
    // So these six are the path used when no menu owns the key - another
    // platform, or a menu that failed to build. Kept for that reason rather
    // than deleted, because neither the fallback nor its removal can be
    // observed from here: the native window takes no scripted keys without
    // accessibility permission, and the browser tab wails dev serves has no
    // menu at all.
    const listener = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return
      const key = event.key.toLowerCase()
      let command: string | null = null
      if (key === "n") command = event.shiftKey ? "new-folder" : "new-document"
      if (key === "o") command = "open-folder"
      if (key === "s") command = "save"
      if (key === "w") command = "close-tab"
      if (key === "d" && event.shiftKey) command = "duplicate-document"
      if (key === "\\") command = "toggle-sidebar"
      if (key === "m" && event.shiftKey) {
        event.preventDefault()
        editorMode.toggle()
        return
      }
      if (!command) return
      event.preventDefault()
      runCommand(command)
    }
    window.addEventListener("keydown", listener)
    return () => {
      unsubscribe()
      window.removeEventListener("keydown", listener)
    }
  }, [activeDocument, editorMode, workspace])

  // A new function here on every render defeats the memo on five thousand tree
  // rows, so the selection change that should touch two rows re-rendered all of
  // them. Measured at two thirds of a second in a five thousand document
  // workspace.
  const moveAndRemapFavourites = useCallback(async (path: string, target: string) => {
    favorites.remap(await workspace.moveEntry(path, target))
  }, [favorites.remap, workspace.moveEntry])

  if (!workspace.snapshot) {
    return <EmptyWorkspace busy={workspace.busy} error={workspace.error} onOpen={workspace.openWorkspace} />
  }

  return (
    <main className="flex h-full flex-col overflow-hidden bg-background text-foreground">
      {/* One window-wide bar: the traffic lights, the workspace, the tabs and
          the save state all live in the same container. */}
      <header
        className="drag-region flex h-13 shrink-0 items-center gap-1 border-b bg-sidebar pe-0"
        style={{ paddingInlineStart: trafficLightInset || undefined }}
      >
        <Tooltip>
          <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label="New folder" onClick={() => setCreateFolderOpen(true)} />}>
            <FolderPlus />
          </TooltipTrigger>
          <TooltipContent side="bottom">New folder</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                className="ms-2 min-w-0 max-w-56 shrink justify-start gap-2 text-[11px] font-semibold"
                onClick={() => void workspace.openWorkspace()}
              />
            }
          >
            <FolderOpen />
            <span className="truncate">{workspace.snapshot.name}</span>
          </TooltipTrigger>
          <TooltipContent side="bottom">Open a different folder</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label="New document" onClick={() => setCreateOpen(true)} />}
          >
            <Plus />
          </TooltipTrigger>
          <TooltipContent side="bottom">New document</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className="ms-1 shrink-0"
                aria-label={sidebarOpen ? "Hide the sidebar" : "Show the sidebar"}
                onClick={() => setSidebarOpen((value) => !value)}
              />
            }
          >
            {sidebarOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
          </TooltipTrigger>
          <TooltipContent side="bottom">{sidebarOpen ? "Hide the sidebar" : "Show the sidebar"}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label={editorMode.mode === "source" ? "Show formatted preview" : "Show Markdown source"} onClick={editorMode.toggle} />}>
            {editorMode.mode === "source" ? <BookOpenText /> : <Code2 />}
          </TooltipTrigger>
          <TooltipContent side="bottom">{editorMode.mode === "source" ? "Formatted preview" : "Markdown source"} · ⇧⌘M</TooltipContent>
        </Tooltip>
        <TabBar
          documents={workspace.documents}
          activePath={workspace.activePath}
          onActivate={workspace.activateDocument}
          onClose={workspace.closeDocument}
        />
        <SaveIndicator state={workspace.saveState} />
      </header>

      <SaveAlert
        error={workspace.error}
        actionError={workspace.actionError}
        conflict={workspace.conflict}
        missingPath={workspace.missingPath}
        readOnlyName={activeDocument?.readOnly ? activeDocument.name : null}
        busy={workspace.saveIssueBusy}
        onResolve={(choice) => void workspace.resolveConflict(choice)}
        onRestore={() => void workspace.restoreDocument()}
        onDismiss={workspace.dismissError}
      />

      <div className="flex min-h-0 flex-1">
        {sidebarOpen && (
          <WorkspaceSidebar
            snapshot={workspace.snapshot}
            activePath={workspace.activePath}
            themeMode={mode}
            favoritePaths={favorites.pathSet}
            width={sidebar.width}
            onOpenDocument={workspace.openDocument}
            onCycleTheme={cycleTheme}
            onToggleFavorite={favorites.toggle}
            onRename={setRenamingEntry}
            onTrash={setTrashingEntry}
            onMove={moveAndRemapFavourites}
            onSetLabel={workspace.setFinderLabel}
            onChooseIcon={workspace.chooseFinderIcon}
            onResetIcon={workspace.resetFinderIcon}
            trashSupported={trashSupport.supported}
            trashDisplayName={trashSupport.displayName}
            onResizeStart={sidebar.beginResize}
            onResizeBy={sidebar.adjust}
          />
        )}

        <section
          id={DOCUMENT_PANEL_ID}
          role="tabpanel"
          aria-labelledby={activeDocument ? documentTabId(activeDocument.path) : undefined}
          className="flex min-w-0 flex-1 flex-col"
        >
          {activeDocument ? (
            <MarkdownEditor
              key={activeDocument.path}
              content={activeDocument.content}
              mode={editorMode.mode}
              onChange={(content) => workspace.updateDocument(activeDocument.path, content)}
            />
          ) : (
            <div className="grid flex-1 place-items-center">
              <p className="text-[11px] text-muted-foreground">
                Choose a document from the sidebar
              </p>
            </div>
          )}
        </section>
      </div>

      <CreateDocumentDialog
        open={createOpen}
        workspacePath={workspace.snapshot.path}
        onOpenChange={setCreateOpen}
        onCreate={workspace.createDocument}
      />
      <CreateFolderDialog open={createFolderOpen} parent={workspace.snapshot.path} onOpenChange={setCreateFolderOpen} onCreate={workspace.createFolder} />
      <RenameEntryDialog
        entry={renamingEntry}
        onOpenChange={(open) => { if (!open) setRenamingEntry(null) }}
        onRename={async (path, name) => {
          const result = await workspace.renameEntry(path, name)
          favorites.remap(result)
        }}
      />
      <TrashEntryDialog
        entry={trashingEntry}
        onOpenChange={(open) => { if (!open) setTrashingEntry(null) }}
        onTrash={async (path) => {
          const result = await workspace.trashEntry(path)
          favorites.remove(result)
        }}
        displayName={trashSupport.displayName}
        recoverable={trashSupport.recoverable}
      />
      <ShortcutGuide visible={commandGuideVisible} />
      <UnsavedChangesDialog
        action={workspace.unsavedAction}
        resolving={workspace.resolvingUnsaved}
        onResolve={(choice) => void workspace.resolveUnsavedAction(choice)}
      />
    </main>
  )
}
