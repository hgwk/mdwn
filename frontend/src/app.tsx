import { BookOpenText, Code2, PanelLeftClose, PanelLeftOpen } from "lucide-react"
import { useCallback, useEffect, useMemo, useState } from "react"

import { ConsumeLaunchPath } from "../wailsjs/go/main/App"
import { EventsOn, WindowToggleMaximise } from "../wailsjs/runtime/runtime"

import { CreateDocumentDialog } from "@/components/create-document-dialog"
import { CreateFolderDialog } from "@/components/create-folder-dialog"
import { DocumentPath } from "@/components/document-path"
import { EmptyDocumentPanel } from "@/components/empty-document-panel"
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
import { Separator } from "@/components/ui/separator"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { WorkspaceSidebar } from "@/components/workspace-sidebar"
import { useTheme } from "@/hooks/use-theme"
import { useFavorites } from "@/hooks/use-favorites"
import { useEditorMode } from "@/hooks/use-editor-mode"
import { useMarkdownLinks } from "@/hooks/use-markdown-links"
import { useTrashTarget } from "@/hooks/use-trash-target"
import { useCommandGuide } from "@/hooks/use-command-guide"
import { useSidebarWidth } from "@/hooks/use-sidebar-width"
import { useWorkspace } from "@/hooks/use-workspace"
import { useTrashSupport } from "@/hooks/use-trash-support"
import { isMac, trafficLightInset } from "@/lib/platform"
import { commandForKey, shortcutKeys, shortcuts } from "@/lib/shortcuts"
import type { WorkspaceEntry } from "@/types"

const toggleSourceKeys = shortcutKeys(shortcuts.find((entry) => entry.command === "toggle-source")!, isMac)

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
  const trashTarget = useTrashTarget(workspace.snapshot?.path, workspace.inspectTrashTarget)
  const activeDocument = useMemo(
    () => workspace.documents.find((document) => document.path === workspace.activePath),
    [workspace.activePath, workspace.documents],
  )
  useMarkdownLinks(workspace.snapshot?.path, workspace.activePath, workspace.openDocument)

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
        case "toggle-source":
          editorMode.toggle()
          break
      }
    }
    const unsubscribe = EventsOn("mdwn:command", runCommand)
    // Six chords in lib/shortcuts.json are also accelerators on the native
    // menu (menu.go), which reaches runCommand through the mdwn:command event.
    // That is not a double-fire: NSApplication offers a key-down to the main
    // menu first, and only forwards it down the responder chain when no item
    // claims it, so the webview never sees Cmd+S while the menu owns it. Toggle
    // sidebar and toggle source have no menu item, which is why they arrive only
    // through this listener.
    //
    // So those six are the path used when no menu owns the key - another
    // platform, or a menu that failed to build. Kept for that reason rather
    // than deleted, because neither the fallback nor its removal can be
    // observed from here: the native window takes no scripted keys without
    // accessibility permission, and the browser tab wails dev serves has no
    // menu at all.
    const listener = (event: KeyboardEvent) => {
      const command = commandForKey(event, isMac)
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
      {/* One window-wide bar carrying only what governs the window: the traffic
          lights, the sidebar, and the tabs. Everything that belongs to the
          workspace or to the open document sits beside that thing instead. */}
      <header
        className="drag-region flex h-13 shrink-0 items-center gap-1 border-b bg-sidebar pe-0"
        style={{ paddingInlineStart: trafficLightInset || undefined }}
      >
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
        <TabBar
          documents={workspace.documents}
          activePath={workspace.activePath}
          onActivate={workspace.activateDocument}
          onClose={workspace.closeDocument}
        />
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
            onTrash={trashTarget.request}
            onMove={moveAndRemapFavourites}
            onSetLabel={workspace.setFinderLabel}
            onChooseIcon={workspace.chooseFinderIcon}
            onResetIcon={workspace.resetFinderIcon}
            onNewDocument={() => setCreateOpen(true)}
            onNewFolder={() => setCreateFolderOpen(true)}
            onOpenWorkspace={() => void workspace.openWorkspace()}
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
            <EmptyDocumentPanel sidebarOpen={sidebarOpen} />
          )}
          {/* Both of these are state of the open document, so they sit under it
              rather than in the window bar. At the sidebar footer's height they
              read as one status line across the window. A failure never relies
              on the quiet indicator here: it opens the banner at the top. With
              no document there is no such state, and saying "Saved" over an
              empty pane would be claiming something untrue. */}
          {activeDocument && (
            <>
              <Separator />
              <footer className="flex h-10 shrink-0 items-center gap-1 pe-2 ps-4">
                <DocumentPath workspacePath={workspace.snapshot.path} documentPath={activeDocument.path} />
                <div className="ms-auto flex shrink-0 items-center gap-1">
                  <Tooltip>
                    <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label={editorMode.mode === "source" ? "Show formatted preview" : "Show Markdown source"} onClick={editorMode.toggle} />}>
                      {editorMode.mode === "source" ? <BookOpenText /> : <Code2 />}
                    </TooltipTrigger>
                    <TooltipContent side="top">{editorMode.mode === "source" ? "Formatted preview" : "Markdown source"} · {toggleSourceKeys}</TooltipContent>
                  </Tooltip>
                  <SaveIndicator state={workspace.saveStateForPath(activeDocument.path)} />
                </div>
              </footer>
            </>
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
        target={trashTarget.target}
        onOpenChange={trashTarget.changeOpen}
        onTrash={async (path, identity) => {
          const result = await workspace.trashEntry(path, identity)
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
