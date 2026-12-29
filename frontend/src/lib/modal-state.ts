import type { UnsavedAction } from "@/hooks/use-unsaved-guard"
import type { TrashTarget, WorkspaceEntry } from "@/types"

/**
 * Whether a modal is in front of the reader.
 *
 * Window shortcuts fired straight past an open dialog: measured in the running
 * app with New document up, Cmd+W closed the document behind it - the dialog
 * stayed and the tab went - and Cmd+\ folded the sidebar away underneath. Cmd+W
 * means close in every Mac app, so reaching for it to dismiss a dialog is the
 * natural thing to do, and it did the one thing the reader could not see.
 *
 * On macOS a sheet owns the key window's commands. This is the one place that
 * decides what counts as such a sheet here, named source by source so a dialog
 * added without being listed shows up as a gap rather than as silence.
 *
 * Setting a folder's icon is not among them either, and neither is renaming in
 * place: both happen on the row itself now, where the reader is already looking,
 * so there is nothing in front of the window to take the commands away.
 *
 * The settings panel is deliberately not among them. It sits beside the document
 * instead of over it, takes nothing away from the reader's view and so should
 * take nothing away from their commands either - closing a tab with the settings
 * up is not the accident that closing one behind a dialog was.
 */
// Each source is typed as the thing it actually holds rather than unknown,
// because the first wiring of this passed the whole useTrashTarget hook - an
// object that is always truthy - and every command stood down for good. The
// suite stayed green; the compiler is what can catch that.
export interface ModalSources {
  creatingDocument: boolean
  creatingFolder: boolean
  renaming: WorkspaceEntry | null
  moving: WorkspaceEntry | null
  trashing: TrashTarget | null
  unsavedPrompt: UnsavedAction | null
  choosingComparison: boolean
  quickOpen: boolean
  goingToHeading: boolean
  searching: boolean
  openRecent: boolean
  sendingReference: boolean
  pastVersions: boolean
}

export function aModalIsOpen(sources: ModalSources): boolean {
  return Object.values(sources).some(Boolean)
}
