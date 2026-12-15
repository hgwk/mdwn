import { useMemo, useState } from "react"

import { ComparisonDialog } from "@/components/comparison-dialog"
import { SettingsPanel, useSettingsPaneWidth } from "@/components/settings-panel"
import { DocumentComparison } from "@/components/document-comparison"
import { DocumentFooter } from "@/components/document-footer"
import { EmptyDocumentPanel } from "@/components/empty-document-panel"
import { EditorFailureBoundary } from "@/components/editor-failure-boundary"
import { EmptyWorkspace } from "@/components/empty-workspace"
import { MarkdownEditor } from "@/components/markdown-editor"
import { ShortcutGuide } from "@/components/shortcut-guide"
import { DOCUMENT_PANEL_ID, documentTabId } from "@/components/tab-bar"
import { UnsavedChangesDialog } from "@/components/unsaved-changes-dialog"
import { WorkspaceAlerts } from "@/components/workspace-alerts"
import { WorkspaceDialogs } from "@/components/workspace-dialogs"
import { WorkspacePickers } from "@/components/workspace-pickers"
import { WorkspaceSidebar } from "@/components/workspace-sidebar"
import { WindowHeader } from "@/components/window-header"
import { useReturnToTheDocument } from "@/lib/field-refusal"
import { useTheme } from "@/hooks/use-theme"
import { useWindowWidth } from "@/hooks/use-window-width"
import { fitPanes, fittedPaneMaximums } from "@/lib/fit-panes"
import { useFavorites } from "@/hooks/use-favorites"
import { useAppCommands } from "@/hooks/use-app-commands"
import { useDocumentNavigation } from "@/hooks/use-document-navigation"
import { useDocumentComparison } from "@/hooks/use-document-comparison"
import { useFavoriteEntryActions } from "@/hooks/use-favorite-entry-actions"
import { useMarkdownLinks } from "@/hooks/use-markdown-links"
import { useWorkspaceDialogState } from "@/hooks/use-workspace-dialog-state"
import { useTrashTarget } from "@/hooks/use-trash-target"
import { useCommandGuide } from "@/hooks/use-command-guide"
import { useSidebarOpen } from "@/hooks/use-sidebar-open"
import { useSidebarWidth } from "@/hooks/use-sidebar-width"
import { useWorkspace } from "@/hooks/use-workspace"
import { useTrashSupport } from "@/hooks/use-trash-support"
import { usePickers } from "@/hooks/use-pickers"
import { useWindowEvents } from "@/hooks/use-window-events"

export function App() {
  const workspace = useWorkspace()
  const trashSupport = useTrashSupport()
  const { mode, cycleTheme, comfort, setComfort, setThemeMode } = useTheme()
  const favorites = useFavorites(workspace.snapshot?.path ?? null, workspace.snapshot?.identity ?? "")
  const comparison = useDocumentComparison(workspace.documents, workspace.activePath, workspace.sessionIdForPath)
  const commandGuideVisible = useCommandGuide()
  const sidebar = useSidebarWidth()
  const { open: sidebarOpen, toggle: toggleSidebar } = useSidebarOpen()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const pickers = usePickers()
  const settingsPane = useSettingsPaneWidth()
  const room = useWindowWidth()
  // Both panes remember a width and neither knows about the other or about
  // the window, which left the document 0 pixels wide at 760x520 with both
  // widened. Drawn to fit; what the reader set is still remembered.
  const panes = { room, sidebar: sidebarOpen ? sidebar.width : 0, settings: settingsOpen ? settingsPane.width : 0 }
  const drawn = fitPanes(panes)
  // What each separator announces as its maximum, so End goes where it says.
  const reach = fittedPaneMaximums(panes)
  // Asking for settings a second time is asking to be back in the panel.
  const [settingsFocusNonce, setSettingsFocusNonce] = useState(0)
  const {
    createOpen, setCreateOpen, createFolderOpen, setCreateFolderOpen,
    renamingEntry, setRenamingEntry, movingEntry, setMovingEntry,
  } = useWorkspaceDialogState(workspace.activationEpoch)
  const trashTarget = useTrashTarget(workspace.snapshot?.path, workspace.activationEpoch, workspace.inspectTrashTarget)
  const activeDocument = useMemo(
    () => workspace.documents.find((document) => document.path === workspace.activePath),
    [workspace.activePath, workspace.documents],
  )
  // Which open document this is, rather than where it currently lives, so a
  // rename does not rebuild the editor. Read here so the key and the editor agree.
  const documentSession = activeDocument ? workspace.sessionIdForPath(activeDocument.path) : undefined
  // Dismissing a strip takes the button the reader just pressed out of the page,
  // and the focus with it. Both strips hand it back here, to whichever pane is
  // drawing the document.
  const [documentRegion, returnToTheDocument] = useReturnToTheDocument<HTMLElement>()
  const favoriteEntryActions = useFavoriteEntryActions(
    favorites.remap, workspace.moveEntry, workspace.renameEntry,
  )
  useMarkdownLinks(workspace.snapshot?.path, workspace.activePath, workspace.openDocument, workspace.reportActionError)

  useWindowEvents(workspace.openFile, workspace.quitApplication)

  const navigation = useDocumentNavigation(workspace)
  const commands = useAppCommands({
    resolvingUnsaved: workspace.resolvingUnsaved,
    modals: {
      creatingDocument: createOpen,
      creatingFolder: createFolderOpen,
      renaming: renamingEntry,
      moving: movingEntry,
      trashing: trashTarget.target,
      unsavedPrompt: workspace.unsavedAction,
      choosingComparison: comparison.picking,
      ...pickers.open,
    },
    onNewDocument: () => setCreateOpen(true),
    onNewFolder: () => setCreateFolderOpen(true),
    onOpenFolder: () => void workspace.openWorkspace(),
    onQuickOpen: () => pickers.show("quickOpen"),
    onSearch: () => pickers.show("searching"),
    onGoToHeading: () => { if (activeDocument) pickers.show("goingToHeading") },
    onCommandPalette: () => pickers.show("commands"),
    onSave: () => { if (activeDocument) void workspace.saveDocument(activeDocument.path) },
    onDuplicate: () => { if (activeDocument) void workspace.duplicateDocument(activeDocument.path) },
    onCloseTab: () => { if (activeDocument) workspace.closeDocument(activeDocument.path) },
    ...navigation,
    onToggleSidebar: toggleSidebar,
    onOpenSettings: () => {
      setSettingsOpen(true)
      setSettingsFocusNonce((count) => count + 1)
    },
  })

  if (!workspace.snapshot) {
    return <EmptyWorkspace busy={workspace.busy} error={workspace.error} recentName={workspace.recentWorkspaceName} onOpen={workspace.openWorkspace} onRetryRecent={workspace.retryRecentWorkspace} />
  }

  return (
    <main
      aria-busy={workspace.resolvingUnsaved || undefined}
      inert={workspace.resolvingUnsaved || undefined}
      className="flex h-full flex-col overflow-hidden bg-background text-foreground"
    >
      <WindowHeader
        sidebarOpen={sidebarOpen}
        onToggleSidebar={toggleSidebar}
        documents={workspace.documents}
        activePath={workspace.activePath}
        onActivate={workspace.activateDocument}
        onClose={workspace.closeDocument}
      />

      <WorkspaceAlerts workspace={workspace} activeDocument={activeDocument} onDismissed={returnToTheDocument} />

      <div className="flex min-h-0 flex-1">
        {sidebarOpen && (
          <WorkspaceSidebar
            snapshot={workspace.snapshot}
            activePath={workspace.activePath}
            themeMode={mode}
            favoritePaths={favorites.pathSet}
            width={drawn.sidebar}
            widthMaximum={reach.sidebar}
            onOpenDocument={workspace.openDocument}
            onCycleTheme={cycleTheme}
            onToggleFavorite={favorites.toggle}
            onRename={setRenamingEntry}
            onRenameTo={favoriteEntryActions.renameAndRemap}
            onTrash={trashTarget.request}
            onMoveRequest={setMovingEntry}
            onMove={favoriteEntryActions.moveAndRemap}
            onSetLabel={workspace.setFinderLabel}
            onSetIcon={workspace.setFolderIcon}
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
          /* Dismissing a strip above takes its own button out of the page and
             the focus lands on the body; this is where it goes instead, when
             nobody else has claimed it. */
          ref={documentRegion}
          id={DOCUMENT_PANEL_ID}
          role="tabpanel"
          aria-labelledby={activeDocument ? documentTabId(activeDocument.path) : undefined}
          className="flex min-w-0 flex-1 flex-col"
        >
          {/* The key rebuilds the editor for a different document - one file's undo
              history and line separator must not reach another - and a rename is
              not a different document. Keyed on the path it was: the reader was
              thrown from line 143 to line 1, undo history with it. */}
          {comparison.comparison ? (
            <DocumentComparison
              left={comparison.comparison.left}
              right={comparison.comparison.right}
              onClose={comparison.stopComparing}
            />
          ) : activeDocument ? (
            /* Keyed like the editor inside it, so a document that could not be
               shown does not keep its message in front of the next one. */
            <EditorFailureBoundary key={`boundary-${documentSession ?? activeDocument.path}`} label={activeDocument.name}>
            <MarkdownEditor
              /* This key is load-bearing, not a hint to React. It rebuilds the
                 editor per document, which is the only thing keeping the undo
                 history from crossing from one document into another: measured
                 in the app on two documents holding the same text, where the
                 history would otherwise have survived the switch and a single
                 undo would have written the previous document's edit into this
                 one, autosaved. The same-document half of this - text replaced
                 from disk - is handled by the effect in source-markdown-editor
                 that clears the history, and that comment records the data loss
                 that earned it. */
              key={documentSession ?? activeDocument.path}
              documentSession={documentSession}
              content={activeDocument.content}
              location={{ workspacePath: workspace.snapshot.path, documentPath: activeDocument.path }}
              documents={workspace.snapshot.tree}
              readOnly={workspace.resolvingUnsaved}
              cannotSave={activeDocument?.readOnly ?? false}
              onChange={(content) => workspace.updateDocument(activeDocument.path, content)}
              onLinkRefused={(message) => workspace.reportActionError(message)}
            />
            </EditorFailureBoundary>
          ) : (
            <EmptyDocumentPanel sidebarOpen={sidebarOpen} />
          )}
          {activeDocument && (
            <DocumentFooter
              workspacePath={workspace.snapshot.path}
              documentPath={activeDocument.path}
              content={activeDocument.content}
              saveState={workspace.saveStateForPath(activeDocument.path)}
              comparable={comparison.candidates.length > 0}
              onCompare={comparison.openPicker}
            />
          )}
        </section>

        {settingsOpen && (
          <SettingsPanel
            pane={settingsPane}
            drawnWidth={drawn.settings}
            widthMaximum={reach.settings}
            focusNonce={settingsFocusNonce}
            onClose={() => setSettingsOpen(false)}
            themeMode={mode}
            onThemeMode={setThemeMode}
            comfort={comfort}
            onComfort={setComfort}
          />
        )}
      </div>

      <WorkspacePickers
        pickers={pickers}
        entries={workspace.snapshot.tree}
        activePath={workspace.activePath}
        onOpenDocument={workspace.openDocument}
        content={activeDocument?.content ?? null}
        onRunCommand={commands.run}
      />
      <ComparisonDialog
        open={comparison.picking}
        activeLabel={comparison.activeLabel}
        candidates={comparison.candidates}
        onOpenChange={comparison.setPicking}
        onCompare={comparison.compareWith}
      />

      <WorkspaceDialogs
        snapshot={workspace.snapshot}
        createOpen={createOpen} setCreateOpen={setCreateOpen}
        createFolderOpen={createFolderOpen} setCreateFolderOpen={setCreateFolderOpen}
        renamingEntry={renamingEntry} setRenamingEntry={setRenamingEntry}
        movingEntry={movingEntry} setMovingEntry={setMovingEntry}
        trashTarget={trashTarget.target} onTrashOpenChange={trashTarget.changeOpen}
        trashDisplayName={trashSupport.displayName} trashRecoverable={trashSupport.recoverable}
        onCreateDocument={workspace.createDocument} onCreateFolder={workspace.createFolder}
        onRename={async (path, name, identity) => { favorites.remap(await workspace.renameEntry(path, name, identity)) }}
        /* The dialog shows the refusal beside its own field, so the strip does
           not say it a second time. A drag goes through the sidebar above and
           still reports, having nothing else to speak for it. */
        onMove={(path, target, sourceIdentity, targetIdentity) =>
          favoriteEntryActions.moveAndRemap(path, target, sourceIdentity, targetIdentity, true)}
        onTrash={async (path, identity) => { favorites.remove(await workspace.trashEntry(path, identity)) }}
      />
      <ShortcutGuide visible={commandGuideVisible && commands.available} />
      <UnsavedChangesDialog
        action={workspace.unsavedAction}
        resolving={workspace.resolvingUnsaved}
        onResolve={(choice) => void workspace.resolveUnsavedAction(choice)}
      />
    </main>
  )
}
