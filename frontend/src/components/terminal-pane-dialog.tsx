import { useMemo } from "react"

import type { terminal } from "../../wailsjs/go/models"
import { PickerDialog, type PickerItem } from "@/components/picker-dialog"
import { shortenName } from "@/lib/display-name"
import { rankDocuments } from "@/lib/quick-open"

interface TerminalPaneDialogProps {
  open: boolean
  panes: readonly terminal.Pane[]
  onOpenChange: (open: boolean) => void
  onChoose: (pane: terminal.Pane) => void
  finalFocus: () => HTMLElement | null
}

type Item = PickerItem & { name: string; relative: string; pane: terminal.Pane }

/** Which terminal pane a reference goes to, by typing part of its name or of
    the session it is in. */
export function TerminalPaneDialog({ open, panes, onOpenChange, onChoose, finalFocus }: TerminalPaneDialogProps) {
  const items = useMemo<Item[]>(() => panes.map((pane) => {
    const place = `${pane.program} · ${pane.place}`
    return { id: `${pane.program} ${pane.id}`, label: shortenName(pane.title), detail: place, name: pane.title, relative: `${place} ${pane.title}`, pane }
  }), [panes])

  return (
    <PickerDialog
      open={open}
      title="Send Reference to Terminal"
      description="Type part of a pane's name, then press Enter to put the reference on its input line. It is not submitted there."
      fieldLabel="Terminal pane"
      placeholder="Send to a terminal pane…"
      listLabel="Terminal panes"
      emptyText="No pane matches."
      items={items}
      // All of them: a pane cut from the list would look closed.
      rank={(list, query) => rankDocuments(list, query, list.length)}
      onOpenChange={onOpenChange}
      onChoose={(item) => onChoose(item.pane)}
      finalFocus={finalFocus}
    />
  )
}
