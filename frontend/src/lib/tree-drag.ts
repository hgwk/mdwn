import type React from "react"

import { isSameOrDescendant } from "@/lib/remap-path"

/** The drag formats a row of the file tree carries: the entry's absolute path,
    and its identity so a move can tell a replaced file from the one dragged. */
export const dragPathType = "application/x-mdwn-path"
export const dragIdentityType = "application/x-mdwn-identity"

/** Whether this drag is a row from this tree.

    A drop target that calls preventDefault says "I will take that", and the
    folder rows said it to anything: a file dragged in from Finder, a selection
    of text, an empty drag. The row lit up, the reader let go, and nothing
    happened - the drop has always ignored what it does not recognise, so the
    offer was the only thing that was wrong, which is the kind of wrong that
    makes an app feel broken rather than act broken.

    Asked by type. During dragover a browser exposes the payload's types and
    withholds its values, which is the whole reason the drag carries a type of
    its own. */
export function carriesARow(event: React.DragEvent): boolean {
  return [...event.dataTransfer.types].includes(dragPathType)
}

/** What this tree is dragging, while it is dragging it.

    A folder cannot go inside itself or inside anything it contains, and the
    backend refuses both by name - but refusing happens after the drop, by which
    time the row has lit up and the reader has let go. To decline instead, the
    row has to know what is coming, and the payload will not say: a browser
    withholds a drag's values until the drop, which is why the offer is asked by
    type. The tree knows anyway, because it started the drag.

    Outside React because it changes during a gesture that must not re-render
    the rows under the pointer, and cleared when the gesture ends so the next
    drag is not judged against a folder nobody is dragging. */
let draggingPath: string | null = null

export function endDrag() {
  draggingPath = null
}

/** Whether this folder could hold what is being dragged: false for the folder
    itself and for everything inside it. */
export function couldHold(target: string): boolean {
  return draggingPath === null || !isSameOrDescendant(target, draggingPath)
}

export function startDrag(event: React.DragEvent, path: string, identity?: string) {
  draggingPath = path
  event.dataTransfer.effectAllowed = "move"
  event.dataTransfer.setData(dragPathType, path)
  event.dataTransfer.setData(dragIdentityType, identity ?? "")
}

export function dropEntry(event: React.DragEvent, target: string, targetIdentity: string, onMove: (path: string, target: string, sourceIdentity: string, targetIdentity: string) => Promise<unknown>) {
  event.preventDefault()
  event.stopPropagation()
  const path = event.dataTransfer.getData(dragPathType)
  const sourceIdentity = event.dataTransfer.getData(dragIdentityType)
  // The workspace action records its user-facing refusal before rejecting.
  // Contain that rejection at the fire-and-forget DOM event boundary.
  if (path && path !== target) void onMove(path, target, sourceIdentity, targetIdentity).catch(() => {})
}
