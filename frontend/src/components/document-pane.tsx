import type { Ref } from "react"

import { AgentNoteStrip } from "@/components/agent-note-strip"
import { ComparisonPane } from "@/components/comparison-pane"
import { DocumentFooter } from "@/components/document-footer"
import { EditorFailureBoundary } from "@/components/editor-failure-boundary"
import { EmptyDocumentPanel } from "@/components/empty-document-panel"
import { HeldTyping } from "@/components/held-typing"
import { MarkdownEditor } from "@/components/markdown-editor"
import { OpeningNotice } from "@/components/opening-notice"
import { DOCUMENT_PANEL_ID, documentTabId } from "@/components/tab-bar"
import { countDocuments } from "@/lib/count-documents"
import { deliverTyping } from "@/lib/held-typing"
import type { AgentNote } from "@/hooks/use-agent-notes"
import type { useDocumentComparison } from "@/hooks/use-document-comparison"
import type { useKeepBoth } from "@/hooks/use-keep-both"
import type { usePastVersions } from "@/hooks/use-past-versions"
import type { useRecoveredEdits } from "@/hooks/use-recovered-edits"
import type { useWorkspace } from "@/hooks/use-workspace"
import type { DocumentSession, WorkspaceSnapshot } from "@/types"
import { t } from "@/lib/i18n"

interface DocumentPaneProps {
  region: Ref<HTMLElement>
  workspace: ReturnType<typeof useWorkspace>
  snapshot: WorkspaceSnapshot
  activeDocument: DocumentSession | undefined
  comparison: ReturnType<typeof useDocumentComparison>
  /** An edit from an earlier run beside its document, while it is being looked at. */
  recovered: Pick<ReturnType<typeof useRecoveredEdits>, "comparison" | "stopComparing">
  /** The reader's edit beside the same with the disk's change in it. */
  both: Pick<ReturnType<typeof useKeepBoth>, "comparison" | "busy" | "keep" | "cancel">
  /** The text of before beside the text of now. */
  versions: Pick<ReturnType<typeof usePastVersions>, "comparison" | "busy" | "restore" | "cancel">
  sidebarOpen: boolean
  /** Places marked as changed by another program. */
  outsideChangeCount: number
  onCompareChanges: () => void
  onClearChanges: () => void
  /** The document being drawn for paper. */
  preparingToPrint?: string | null
  /** What a program said about this document when it opened it. */
  note: AgentNote | undefined
  onDismissNote: () => void
}

/** The document in front: its editor, or two documents side by side, with the
    footer under it. */
export function DocumentPane({
  region, workspace, snapshot, activeDocument, comparison, recovered, both, versions, sidebarOpen,
  outsideChangeCount, onCompareChanges, onClearChanges, preparingToPrint = null, note, onDismissNote,
}: DocumentPaneProps) {
  // Which open document this is, rather than where it currently lives, so a
  // rename does not rebuild the editor. Read here so the key and the editor agree.
  const documentSession = activeDocument ? workspace.sessionIdForPath(activeDocument.path) : undefined
  const compared = recovered.comparison ?? comparison.comparison
  return (
    <section
      /* Dismissing a strip above takes its own button out of the page and
         the focus lands on the body; this is where it goes instead, when
         nobody else has claimed it. */
      ref={region}
      id={DOCUMENT_PANEL_ID}
      role="tabpanel"
      aria-labelledby={activeDocument ? documentTabId(activeDocument.path) : undefined}
      className="relative flex min-w-0 flex-1 flex-col"
    >
      <OpeningNotice path={workspace.openingPath} />
      <OpeningNotice path={workspace.openingPath ? null : preparingToPrint} doing={t("Preparing to print")} after={0} />
      {workspace.openingPath && workspace.typingWaits && (
        <HeldTyping
          key={workspace.openingPath}
          path={workspace.openingPath}
          onTyped={(text) => deliverTyping(workspace.typingGoesTo(), text)}
          onStay={activeDocument && (() => workspace.activateDocument(activeDocument.path))}
          onRefused={workspace.reportActionError}
        />
      )}
      <AgentNoteStrip note={both.comparison ?? versions.comparison ?? compared ? undefined : note} onDismiss={onDismissNote} />
      {/* The key rebuilds the editor for a different document - one file's undo
          history and line separator must not reach another - and a rename is
          not a different document. Keyed on the path it was: the reader was
          thrown from line 143 to line 1, undo history with it. */}
      {both.comparison ? (
        <ComparisonPane
          {...both.comparison}
          choice={{ label: t("Keep both"), busy: both.busy, onChoose: () => void both.keep() }}
          onClose={both.cancel}
        />
      ) : versions.comparison ? (
        <ComparisonPane
          {...versions.comparison}
          choice={activeDocument?.readOnly ? undefined : { label: t("Restore this version"), busy: versions.busy, onChoose: () => void versions.restore() }}
          onClose={versions.cancel}
        />
      ) : compared ? (
        <ComparisonPane
          left={compared.left}
          right={compared.right}
          onClose={recovered.comparison ? recovered.stopComparing : comparison.stopComparing}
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
          location={{ workspacePath: snapshot.path, documentPath: activeDocument.path }}
          documents={snapshot.tree}
          readOnly={workspace.resolvingUnsaved}
          cannotSave={activeDocument?.readOnly ?? false}
          onChange={(content) => workspace.updateDocument(activeDocument.path, content)}
          onLinkRefused={(message) => workspace.reportActionError(message)}
        />
        </EditorFailureBoundary>
      ) : (
        <EmptyDocumentPanel sidebarOpen={sidebarOpen} noDocuments={countDocuments(snapshot.tree) === 0} />
      )}
      {activeDocument && (
        <DocumentFooter
          workspacePath={snapshot.path}
          documentPath={activeDocument.path}
          content={activeDocument.content}
          saveState={workspace.saveStateForPath(activeDocument.path)}
          comparable={comparison.candidates.length > 0}
          onCompare={comparison.openPicker}
          outsideChangeCount={outsideChangeCount}
          onCompareChanges={onCompareChanges}
          onClearChanges={onClearChanges}
        />
      )}
    </section>
  )
}
