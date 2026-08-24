import { PanelLeftClose, PanelLeftOpen } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import { ConsumeLaunchPath } from "../wailsjs/go/main/App"
import { EventsOn, WindowToggleMaximise } from "../wailsjs/runtime/runtime"

import { DocumentFooter } from "@/components/document-footer"
import { EmptyDocumentPanel } from "@/components/empty-document-panel"
import { EmptyWorkspace } from "@/components/empty-workspace"
import { MarkdownEditor } from "@/components/markdown-editor"
import { OperationAlert } from "@/components/operation-alert"
import { SaveAlert } from "@/components/save-alert"
import { ShortcutGuide } from "@/components/shortcut-guide"
import { DOCUMENT_PANEL_ID, documentTabId, TabBar } from "@/components/tab-bar"
import { UnsavedChangesDialog } from "@/components/unsaved-changes-dialog"
import { WorkspaceDialogs } from "@/components/workspace-dialogs"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { WorkspaceSidebar } from "@/components/workspace-sidebar"
import { Wordmark } from "@/components/wordmark"
import { useTheme } from "@/hooks/use-theme"
import { useFavorites } from "@/hooks/use-favorites"
import { useEditorMode } from "@/hooks/use-editor-mode"
import { useFavoriteEntryActions } from "@/hooks/use-favorite-entry-actions"
import { useMarkdownLinks } from "@/hooks/use-markdown-links"
import { useSafeEditorModeToggle } from "@/hooks/use-safe-editor-mode-toggle"
import { useWorkspaceDialogState } from "@/hooks/use-workspace-dialog-state"
import { useTrashTarget } from "@/hooks/use-trash-target"
import { useCommandGuide } from "@/hooks/use-command-guide"
import { useSidebarWidth } from "@/hooks/use-sidebar-width"
import { useWorkspace } from "@/hooks/use-workspace"
import { useTrashSupport } from "@/hooks/use-trash-support"
import { isMac, trafficLightInset } from "@/lib/platform"
import { aModalIsOpen } from "@/lib/modal-state"
import { commandForKey } from "@/lib/shortcuts"

export function App() {
  const workspace = useWorkspace()
  const trashSupport = useTrashSupport()
  const { mode, cycleTheme } = useTheme()
  const favorites = useFavorites(workspace.snapshot?.path ?? null, workspace.snapshot?.identity ?? "")
  const editorMode = useEditorMode()
  const commandGuideVisible = useCommandGuide()
  const sidebar = useSidebarWidth()
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const {
    createOpen, setCreateOpen, createFolderOpen, setCreateFolderOpen,
    renamingEntry, setRenamingEntry, movingEntry, setMovingEntry, iconEntry, setIconEntry,
  } = useWorkspaceDialogState(workspace.activationEpoch)
  const trashTarget = useTrashTarget(workspace.snapshot?.path, workspace.activationEpoch, workspace.inspectTrashTarget)
  const activeDocument = useMemo(
    () => workspace.documents.find((document) => document.path === workspace.activePath),
    [workspace.activePath, workspace.documents],
  )
  // Which open document this is, rather than where it currently lives, so a
  // rename does not rebuild the editor. Read here so the key and the editor agree.
  const documentSession = activeDocument ? workspace.sessionIdForPath(activeDocument.path) : undefined
  const toggleEditorMode = useSafeEditorModeToggle({
    mode: editorMode.mode,
    activePath: activeDocument?.path ?? null,
    dirty: activeDocument?.dirty ?? false,
    saveDocument: workspace.saveDocument,
    toggle: editorMode.toggle,
  })
  const favoriteEntryActions = useFavoriteEntryActions(
    favorites.remap, workspace.moveEntry, workspace.renameEntry,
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
      if (workspace.resolvingUnsaved) return
      // A sheet owns the key window's commands. Without this, Cmd+W closed the
      // document behind an open dialog - the dialog stayed and the tab went, and
      // Cmd+W is what a Mac reader presses to dismiss a dialog. Guarded here
      // rather than in the listener so the native menu's accelerators, which
      // arrive as mdwn:command, stand down with it.
      if (aModalIsOpen({
        creatingDocument: createOpen,
        creatingFolder: createFolderOpen,
        renaming: renamingEntry,
        moving: movingEntry,
        settingIcon: iconEntry,
        trashing: trashTarget.target,
        unsavedPrompt: workspace.unsavedAction,
      })) return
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
          void toggleEditorMode()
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
    // The dialog states are read by the guard above, so they belong here rather
    // than relying on workspace being a fresh object every render to keep the
    // closure current.
  }, [
    activeDocument, toggleEditorMode, workspace,
    createOpen, createFolderOpen, renamingEntry, movingEntry, iconEntry, trashTarget.target,
  ])

  if (!workspace.snapshot) {
    return <EmptyWorkspace busy={workspace.busy} error={workspace.error} recentName={workspace.recentWorkspaceName} onOpen={workspace.openWorkspace} onRetryRecent={workspace.retryRecentWorkspace} />
  }

  return (
    <main
      aria-busy={workspace.resolvingUnsaved || undefined}
      inert={workspace.resolvingUnsaved || undefined}
      className="flex h-full flex-col overflow-hidden bg-background text-foreground"
    >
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
        <Wordmark className="me-3 ms-2 h-4 shrink-0 text-muted-foreground/70" />
      </header>

      <SaveAlert
        issue={workspace.saveIssue}
        issueLabel={workspace.saveIssueLabel}
        actionError={workspace.actionError}
        readOnlyName={activeDocument?.readOnly ? activeDocument.name : null}
        busy={workspace.saveIssueBusy}
        onResolve={(path, choice) => void workspace.resolveConflict(path, choice)}
        onRestore={(path) => void workspace.restoreDocument(path)}
        onRetry={(path) => void workspace.retryDocument(path)}
        onDismiss={workspace.dismissError}
      />
      <OperationAlert message={workspace.operationAlert} retryable={workspace.operationAlertRetryable} busy={workspace.operationRetryBusy} onRetry={() => void workspace.retryOperationWorkspace()} onDismiss={workspace.dismissOperationError} />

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
            onRenameTo={favoriteEntryActions.renameAndRemap}
            onTrash={trashTarget.request}
            onMoveRequest={setMovingEntry}
            onMove={favoriteEntryActions.moveAndRemap}
            onSetLabel={workspace.setFinderLabel}
            onSetIconRequest={setIconEntry}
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
          {/* The key rebuilds the editor for a different document - one file's undo
              history and line separator must not reach another - and a rename is
              not a different document. Keyed on the path it was: the reader was
              thrown from line 143 to line 1, undo history with it. */}
          {activeDocument ? (
            <MarkdownEditor
              key={documentSession ?? activeDocument.path}
              documentSession={documentSession}
              onEdit={() => { if (editorMode.mode === "formatted") void toggleEditorMode() }}
              content={activeDocument.content}
              mode={editorMode.mode}
              readOnly={workspace.resolvingUnsaved}
              cannotSave={activeDocument?.readOnly ?? false}
              onChange={(content) => workspace.updateDocument(activeDocument.path, content)}
            />
          ) : (
            <EmptyDocumentPanel sidebarOpen={sidebarOpen} />
          )}
          {activeDocument && (
            <DocumentFooter
              workspacePath={workspace.snapshot.path}
              documentPath={activeDocument.path}
              mode={editorMode.mode}
              saveState={workspace.saveStateForPath(activeDocument.path)}
              onToggleMode={toggleEditorMode}
            />
          )}
        </section>
      </div>

      <WorkspaceDialogs
        snapshot={workspace.snapshot}
        createOpen={createOpen} setCreateOpen={setCreateOpen}
        createFolderOpen={createFolderOpen} setCreateFolderOpen={setCreateFolderOpen}
        renamingEntry={renamingEntry} setRenamingEntry={setRenamingEntry}
        movingEntry={movingEntry} setMovingEntry={setMovingEntry}
        iconEntry={iconEntry} setIconEntry={setIconEntry} onSetIcon={workspace.setFolderIcon}
        trashTarget={trashTarget.target} onTrashOpenChange={trashTarget.changeOpen}
        trashDisplayName={trashSupport.displayName} trashRecoverable={trashSupport.recoverable}
        onCreateDocument={workspace.createDocument} onCreateFolder={workspace.createFolder}
        onRename={async (path, name, identity) => { favorites.remap(await workspace.renameEntry(path, name, identity)) }}
        onMove={favoriteEntryActions.moveAndRemap}
        onTrash={async (path, identity) => { favorites.remove(await workspace.trashEntry(path, identity)) }}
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
