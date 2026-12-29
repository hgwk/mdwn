import { DocumentPane } from "@/components/document-pane"

const { useWorkspace } = await import("./use-workspace")
const { useWorkspaceSession } = await import("./use-workspace-session")
const { useRecoveryCopies } = await import("./use-recovery-copies")
const { useRecoveredEdits } = await import("./use-recovered-edits")
const { useKeepBoth } = await import("./use-keep-both")
const { useClosedTabs } = await import("./use-closed-tabs")
// There from the start, so no import holds a step up.
await import("@/lib/merge-changes")
const { useCliCommands } = await import("./use-cli-commands")
const { useDocumentComparison } = await import("./use-document-comparison")

type Handle = ReturnType<typeof useParts>
export let now: Handle
/** The documents a question is about, as they were when it was asked: one can be
    renamed by another program before it is answered, or as it is asked. */
export const hadNames = new Map<number | undefined, string[]>()
export let asking: { action: unknown; sessions: Set<number | undefined> } = { action: null, sessions: new Set() }

function useParts() {
  const workspace = useWorkspace()
  const returning = useWorkspaceSession(workspace)
  const copies = useRecoveryCopies(workspace)
  const recovered = useRecoveredEdits(workspace, copies)
  const both = useKeepBoth(workspace)
  const closed = useClosedTabs(workspace)
  const comparison = useDocumentComparison(workspace.documents, workspace.activePath, workspace.sessionIdForPath, workspace.snapshot?.path, returning)
  useCliCommands(workspace, comparison, () => {})
  return { workspace, recovered, both, closed, comparison }
}

/** The parts of the window that hold text, wired as App wires them. */
export function Window({ editing }: { editing: boolean }) {
  now = useParts()
  const { workspace, recovered, both, comparison } = now
  const { unsavedAction: action, documents, sessionIdForPath } = workspace
  for (const { path, name } of documents) hadNames.set(sessionIdForPath(path), [...new Set([...hadNames.get(sessionIdForPath(path)) ?? [], name])])
  if (action && asking.action !== action) {
    const names = [...action.documentNames, ...action.goneNames ?? []]
    asking = { action, sessions: new Set(documents.map(({ path }) => sessionIdForPath(path)).filter((session) => hadNames.get(session)?.some((name) => names.includes(name)))) }
  }
  // The question itself, which is a dialog of App's.
  const question = action && <div role="alertdialog" />
  if (!editing || !workspace.snapshot) return question
  return (
    <>
    {question}
    <DocumentPane
      region={null} workspace={workspace} snapshot={workspace.snapshot} comparison={comparison} recovered={recovered} both={both} versions={{ comparison: null, busy: false, restore: async () => {}, cancel: () => {} }}
      activeDocument={workspace.documents.find((document) => document.path === workspace.activePath)}
      sidebarOpen outsideChangeCount={0} onCompareChanges={() => {}} onClearChanges={() => {}} note={undefined} onDismissNote={() => {}}
    />
    </>
  )
}
