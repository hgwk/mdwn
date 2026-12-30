import { useEffect, useMemo, useState } from "react"

import type { terminal } from "../../wailsjs/go/models"
import { PickerDialog, type PickerItem } from "@/components/picker-dialog"
import { shortenName } from "@/lib/display-name"
import { rankDocuments } from "@/lib/quick-open"
import { t } from "@/lib/i18n"

interface TerminalPaneDialogProps {
  open: boolean
  panes: readonly terminal.Pane[]
  onOpenChange: (open: boolean) => void
  onChoose: (pane: terminal.Pane, note: string) => void
  finalFocus: () => HTMLElement | null
}

type Item = PickerItem & { name: string; relative: string; pane: terminal.Pane }

/** Which terminal pane a reference goes to, by typing part of its name or of
    the session it is in, and what to say to the agent there with it. */
export function TerminalPaneDialog({ open, panes, onOpenChange, onChoose, finalFocus }: TerminalPaneDialogProps) {
  const items = useMemo<Item[]>(() => panes.map((pane) => {
    const place = `${pane.program} · ${pane.place}`
    return { id: `${pane.program} ${pane.id}`, label: shortenName(pane.title), detail: place, name: pane.title, relative: `${place} ${pane.title}`, pane }
  }), [panes])

  const [note, setNote] = useState("")
  useEffect(() => { if (open) setNote("") }, [open])

  return (
    <PickerDialog
      open={open}
      title={t("Send Reference to Terminal")}
      description={t("Type part of a pane's name, then press Enter to put the reference on its input line. A note to go with it can be written below. It is not submitted there.")}
      fieldLabel={t("Terminal pane")}
      placeholder={t("Send to a terminal pane…")}
      listLabel={t("Terminal panes")}
      emptyText={t("No pane matches.")}
      items={items}
      // All of them: a pane cut from the list would look closed.
      rank={(list, query) => rankDocuments(list, query, list.length)}
      onOpenChange={onOpenChange}
      onChoose={(item) => onChoose(item.pane, note)}
      footer={(chooseActive) => (
        <input
          className="h-8 w-full border-t px-2 text-foreground outline-none placeholder:text-muted-foreground"
          aria-label={t("Note to send with the reference")}
          placeholder={t("Add a note, such as “make this shorter” (Tab)")}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          onKeyDown={(event) => {
            // The Enter that ends a Hangul composition is not a choice; see PickerDialog.
            if (event.key !== "Enter" || event.nativeEvent.isComposing || event.keyCode === 229) return
            event.preventDefault()
            chooseActive()
          }}
        />
      )}
      finalFocus={finalFocus}
    />
  )
}
