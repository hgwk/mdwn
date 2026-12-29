import { type DragEvent, useState } from "react"

/** A drag's own type, so a file, a tree row or a selection of text dragged over
    the strip is not taken for a tab. */
const dragTabType = "application/x-mdwn-tab"

const carriesATab = (event: DragEvent) => [...event.dataTransfer.types].includes(dragTabType)

/** The gap the pointer is nearest: past a tab's middle is after it. */
function slotAt(strip: Element, x: number): number {
  return [...strip.querySelectorAll("[data-tab-slot]")].filter((tab) => {
    const { left, width } = tab.getBoundingClientRect()
    return x > left + width / 2
  }).length
}

/** Dragging a tab along the strip. `slot` is the gap it would land in, while a
    tab is over the strip. */
export function useTabDrag(onMove: (path: string, slot: number) => void) {
  const [slot, setSlot] = useState<number | null>(null)
  return {
    slot,
    tab: (path: string) => ({
      draggable: true,
      onDragStart: (event: DragEvent) => {
        event.dataTransfer.effectAllowed = "move"
        event.dataTransfer.setData(dragTabType, path)
      },
      onDragEnd: () => setSlot(null),
    }),
    strip: {
      onDragOver: (event: DragEvent) => {
        if (!carriesATab(event)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = "move"
        setSlot(slotAt(event.currentTarget, event.clientX))
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSlot(null)
      },
      onDrop: (event: DragEvent) => {
        setSlot(null)
        if (!carriesATab(event)) return
        event.preventDefault()
        onMove(event.dataTransfer.getData(dragTabType), slotAt(event.currentTarget, event.clientX))
      },
    },
  }
}
