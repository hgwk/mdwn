import { lazy, Suspense, useCallback, useMemo, useRef, useState } from "react"

import { ComparisonDialog } from "@/components/comparison-dialog"
import { DocumentPane } from "@/components/document-pane"
import { EmptyWorkspace } from "@/components/empty-workspace"
import { OutlinePane } from "@/components/outline-pane"
import { OpenRecentDialog } from "@/components/open-recent-dialog"
import { PastVersionsDialog } from "@/components/past-versions-dialog"
import { RecoveryAlert } from "@/components/recovery-alert"
import { ReferenceNotice } from "@/components/reference-notice"
import { RecoveryScreen } from "@/components/recovery-screen"
import { ShortcutGuide } from "@/components/shortcut-guide"
import { UnsavedChangesDialog } from "@/components/unsaved-changes-dialog"
import { WorkspaceAlerts } from "@/components/workspace-alerts"
import { WorkspaceDialogs } from "@/components/workspace-dialogs"
import { WorkspacePickers } from "@/components/workspace-pickers"
import { WorkspaceSidebar } from "@/components/workspace-sidebar"
import { WindowHeader } from "@/components/window-header"
import { findInDocument } from "@/lib/front-editor"
import { useReturnToTheDocument } from "@/lib/field-refusal"
import { useTheme } from "@/hooks/use-theme"
import { moveTab } from "@/lib/tab-order"
import { useFavorites } from "@/hooks/use-favorites"
import { useForgetClosed } from "@/hooks/use-forget-closed"
import { useAgentNotes } from "@/hooks/use-agent-notes"
import { useAgentReference } from "@/hooks/use-agent-reference"
import { useAppCommands } from "@/hooks/use-app-commands"
import { useDocumentNavigation } from "@/hooks/use-document-navigation"
import { useChangedDocumentMarks } from "@/hooks/use-changed-documents"
import { useDocumentComparison } from "@/hooks/use-document-comparison"
import { useFavoriteEntryActions } from "@/hooks/use-favorite-entry-actions"
import { useKeepBoth } from "@/hooks/use-keep-both"
import { useMarkdownLinks } from "@/hooks/use-markdown-links"
import { useWorkspaceDialogState } from "@/hooks/use-workspace-dialog-state"
import { useTrashTarget } from "@/hooks/use-trash-target"
import { useCommandGuide } from "@/hooks/use-command-guide"
import { useCliCommands } from "@/hooks/use-cli-commands"
import { useOutsideChanges } from "@/hooks/use-outside-changes"
import { usePanes } from "@/hooks/use-panes"
import { useClosedTabs } from "@/hooks/use-closed-tabs"
import { useRecoveredEdits } from "@/hooks/use-recovered-edits"
import { useRecoveryCopies } from "@/hooks/use-recovery-copies"
import { useWorkspace } from "@/hooks/use-workspace"
import { useWorkspaceSession } from "@/hooks/use-workspace-session"
import { useTrashSupport } from "@/hooks/use-trash-support"
import { usePrintDocument } from "@/hooks/use-print-document"
import { awaitedTyping } from "@/lib/unopened-typing"
import { usePastVersions } from "@/hooks/use-past-versions"
import { usePickers } from "@/hooks/use-pickers"
import { useWindowEvents } from "@/hooks/use-window-events"
import { t } from "@/lib/i18n"

// Not needed until it is opened.
const SettingsPanel = lazy(async () => ({ default: (await import("@/components/settings-panel")).SettingsPanel }))

export function App() {
  const documentMoved = useRef((_from: string, _to: string) => {})
  const workspace = useWorkspace((from, to) => documentMoved.current(from, to))
  const tabsReturning = useWorkspaceSession(workspace)
  const recoveryCopies = useRecoveryCopies(workspace)
  const recovered = useRecoveredEdits(workspace, recoveryCopies)
  const both = useKeepBoth(workspace)
  const closedTabs = useClosedTabs(workspace)
  useForgetClosed(workspace)
  const trashSupport = useTrashSupport()
  const { mode, cycleTheme, comfort, setComfort, setThemeMode } = useTheme()
  const favorites = useFavorites(workspace.snapshot?.path ?? null, workspace.snapshot?.identity ?? "", workspace.snapshot?.tree)
  documentMoved.current = (oldPath, newPath) => favorites.remap({ oldPath, newPath, isDir: false })
  const comparison = useDocumentComparison(workspace.documents, workspace.activePath, workspace.sessionIdForPath, workspace.snapshot?.path, tabsReturning)
  const commandGuideVisible = useCommandGuide()
  const pickers = usePickers()
  const { sidebar, sidebarOpen, toggleSidebar, settingsPane, settingsOpen, settingsFocusNonce, openSettings, closeSettings, drawn, reach, outline } = usePanes(() => workspace.reportActionError(t("There is no room for the outline beside the text. Widen the window, or hide the sidebar or the settings.")))
  const versions = usePastVersions(workspace, () => pickers.show("pastVersions"))
  const { outsideChangeCount, ...outsideChanges } = useOutsideChanges((content) => { versions.cancel(); comparison.compareWithBefore(content) })
  const {
    createOpen, setCreateOpen, createFolderOpen, setCreateFolderOpen,
    renamingEntry, setRenamingEntry, movingEntry, setMovingEntry,
  } = useWorkspaceDialogState(workspace.activationEpoch)
  const trashTarget = useTrashTarget(workspace.snapshot?.path, workspace.activationEpoch, workspace.inspectTrashTarget)
  const activeDocument = useMemo(
    () => workspace.documents.find((document) => document.path === workspace.activePath),
    [workspace.activePath, workspace.documents],
  )
  // Dismissing a strip takes the button the reader just pressed out of the page,
  // and the focus with it. Both strips hand it back here, to whichever pane is
  // drawing the document.
  const [documentRegion, returnToTheDocument] = useReturnToTheDocument<HTMLElement>()
  const favoriteEntryActions = useFavoriteEntryActions(
    favorites.remap, workspace.moveEntry, workspace.renameEntry,
  )
  useMarkdownLinks(workspace.snapshot?.path, workspace.activePath, workspace.openDocument, workspace.reportActionError)

  useWindowEvents(workspace.openFile, workspace.quitApplication, workspace.unsavedAction !== null)
  const stopComparing = () => { both.cancel(); versions.cancel(); recovered.stopComparing(); comparison.stopComparing() }
  // The document in front too: a comparison covers it, and its own tab is the way back.
  const toDocument = useRef(stopComparing)
  toDocument.current = stopComparing
  const activateDocument = useCallback((path: string) => { toDocument.current(); workspace.activateDocument(path) }, [workspace.activateDocument])
  const openDocument = useCallback((path: string) => { toDocument.current(); return workspace.openDocument(path) }, [workspace.openDocument])
  const agentNotes = useAgentNotes(activeDocument && workspace.sessionIdForPath(activeDocument.path))
  useCliCommands(workspace, { comparison: both.comparison ?? versions.comparison ?? recovered.comparison ?? comparison.comparison, stopComparing, compareFiles: (left, right) => { stopComparing(); comparison.compareFiles(left, right) } }, agentNotes.keep)

  const navigation = useDocumentNavigation(workspace)
  const { anyChanged, openNextChanged } = useChangedDocumentMarks(workspace)
  const printing = usePrintDocument(workspace)
  const reference = useAgentReference(workspace, () => pickers.show("sendingReference"))
  const commands = useAppCommands({
    resolvingUnsaved: workspace.resolvingUnsaved,
    workspaceOpen: workspace.snapshot !== null,
    openTabs: workspace.documents.length,
    documentOpen: activeDocument !== undefined,
    outsideChangeCount,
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
    onOpenRecent: () => pickers.show("openRecent"),
    onQuickOpen: () => pickers.show("quickOpen"),
    onSearch: () => pickers.show("searching"),
    onGoToHeading: () => pickers.show("goingToHeading"),
    onFind: findInDocument,
    onCommandPalette: () => pickers.show("commands"),
    onSave: () => { if (activeDocument) void workspace.saveDocument(activeDocument.path) },
    onDuplicate: () => { if (activeDocument) void workspace.duplicateDocument(activeDocument.path) },
    onPastVersions: versions.list,
    onCopyReference: reference.copySelection,
    onSendReference: reference.send,
    onPrint: printing.print,
    onCloseTab: () => { if (activeDocument) void closedTabs.close(activeDocument.path) },
    onReopenTab: () => void closedTabs.reopen(),
    ...navigation,
    onNextChangedDocument: openNextChanged,
    nothingFor: [...navigation.nothingFor, ...(anyChanged ? [] : ["next-changed-document", "see-changed-documents"]), ...(closedTabs.canReopen ? [] : ["reopen-closed-tab"])],
    ...outsideChanges,
    onToggleSidebar: toggleSidebar,
    onToggleOutline: () => {
      if (document.activeElement?.closest(".mdwn-outline")) returnToTheDocument()
      outline.toggle()
    },
    onOpenSettings: openSettings,
  })

  const openRecent = <OpenRecentDialog open={pickers.open.openRecent} folders={workspace.recentFolders} onOpenChange={pickers.change("openRecent")} onOpen={(path) => void workspace.openRecentFolder(path)} onOpenOther={() => void workspace.openWorkspace()} onClear={workspace.clearRecentFolders} />

  const recoveryAlert = <RecoveryAlert recovered={recovered} failure={recoveryCopies.failure} onDismissFailure={recoveryCopies.dismissFailure} onDismissed={returnToTheDocument} />

  const settings = settingsOpen && (
    <Suspense><SettingsPanel
      pane={settingsPane}
      drawnWidth={drawn.settings}
      widthMaximum={reach.settings}
      focusNonce={settingsFocusNonce}
      onClose={closeSettings}
      themeMode={mode}
      onThemeMode={setThemeMode}
      comfort={comfort}
      onComfort={setComfort}
    /></Suspense>
  )

  if (!workspace.snapshot) {
    return <><RecoveryScreen alert={recoveryAlert} recovered={{ ...recovered, comparison: recovered.comparison ?? comparison.comparison, stopComparing }}><EmptyWorkspace busy={workspace.busy} error={workspace.error} recentName={workspace.recentWorkspaceName} recentFolders={workspace.recentFolders} onOpen={workspace.openWorkspace} onOpenRecent={workspace.openRecentFolder} onRetryRecent={workspace.retryRecentWorkspace} />{settings}</RecoveryScreen>{openRecent}</>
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
        onActivate={activateDocument}
        onClose={closedTabs.close}
        onMove={(path, slot) => workspace.replaceDocuments((current) => moveTab(current, path, slot))}
      />

      <WorkspaceAlerts workspace={workspace} activeDocument={activeDocument} both={both} onDismissed={returnToTheDocument} />
      {recoveryAlert}
      <ReferenceNotice notice={reference.notice} onDismiss={() => { returnToTheDocument(); reference.dismissNotice() }} />

      <div className="flex min-h-0 flex-1">
        {sidebarOpen && (
          <WorkspaceSidebar
            snapshot={workspace.snapshot}
            activePath={workspace.activePath}
            themeMode={mode}
            favoritePaths={favorites.pathSet}
            width={drawn.sidebar}
            widthMaximum={reach.sidebar}
            onOpenDocument={openDocument}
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
            onOpenWorkspace={() => workspace.recentFolders.length ? pickers.show("openRecent") : void workspace.openWorkspace()}
            trashSupported={trashSupport.supported}
            trashDisplayName={trashSupport.displayName}
            onResizeStart={sidebar.beginResize}
            onResizeBy={sidebar.adjust}
            onResizeReset={sidebar.reset}
          />
        )}

        <DocumentPane
          region={documentRegion}
          workspace={workspace}
          snapshot={workspace.snapshot}
          activeDocument={activeDocument}
          comparison={comparison}
          recovered={recovered}
          both={both}
          versions={versions}
          sidebarOpen={sidebarOpen}
          outsideChangeCount={outsideChangeCount}
          onCompareChanges={outsideChanges.onCompareChanges}
          onClearChanges={outsideChanges.onClearChanges}
          preparingToPrint={printing.preparing}
          note={agentNotes.note}
          onDismissNote={() => { returnToTheDocument(); agentNotes.dismiss() }}
        />

        {/* Next to its document; the settings keep the edge of the window. */}
        {outline.shown && activeDocument && !(both.comparison ?? versions.comparison ?? recovered.comparison ?? comparison.comparison) && (
          <OutlinePane key={workspace.sessionIdForPath(activeDocument.path)} content={activeDocument.content} />
        )}
        {settings}
      </div>

      {openRecent}
      <WorkspacePickers
        pickers={pickers}
        entries={workspace.snapshot.tree}
        activePath={workspace.activePath}
        onOpenDocument={openDocument}
        content={activeDocument?.content ?? null}
        onRunCommand={commands.run}
        commandListed={commands.listed}
        panes={reference.panes}
        onChoosePane={reference.sendTo}
      />
      <ComparisonDialog
        open={comparison.picking}
        activeLabel={comparison.activeLabel}
        candidates={comparison.candidates}
        onOpenChange={comparison.setPicking}
        onCompare={(path) => { versions.cancel(); comparison.compareWith(path) }}
      />
      <PastVersionsDialog open={pickers.open.pastVersions} versions={versions.versions} onOpenChange={pickers.change("pastVersions")} onChoose={versions.choose} />

      <WorkspaceDialogs
        snapshot={workspace.snapshot}
        createOpen={createOpen} setCreateOpen={setCreateOpen}
        createFolderOpen={createFolderOpen} setCreateFolderOpen={setCreateFolderOpen}
        renamingEntry={renamingEntry} setRenamingEntry={setRenamingEntry}
        movingEntry={movingEntry} setMovingEntry={setMovingEntry}
        trashTarget={trashTarget.target} onTrashOpenChange={trashTarget.changeOpen}
        trashDisplayName={trashSupport.displayName} trashRecoverable={trashSupport.recoverable}
        onCreateDocument={workspace.createDocument} onPasteRefused={workspace.reportActionError} onCreateFolder={workspace.createFolder}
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
        unsaved={[...recoveryCopies.unsaved, ...awaitedTyping()]}
        resolving={workspace.resolvingUnsaved}
        onResolve={(choice) => void workspace.resolveUnsavedAction(choice)}
      />
    </main>
  )
}
