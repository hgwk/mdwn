import { useMemo } from "react"

import type { versions } from "../../wailsjs/go/models"
import { PickerDialog, type PickerItem } from "@/components/picker-dialog"
import { versionTime } from "@/lib/version-time"

interface PastVersionsDialogProps {
  open: boolean
  versions: readonly versions.Version[]
  onOpenChange: (open: boolean) => void
  onChoose: (id: string) => void
}

/** What the document held before, by when it was written. */
export function PastVersionsDialog({ open, versions, onOpenChange, onChoose }: PastVersionsDialogProps) {
  const items = useMemo<PickerItem[]>(() => versions.map(({ id, modifiedAt }) => ({ id, label: versionTime(modifiedAt) })), [versions])
  return (
    <PickerDialog
      open={open}
      title="Past Versions"
      description="Choose a version to see it beside the text of now."
      fieldLabel="Date or time"
      placeholder="Compare with a past version…"
      listLabel="Past versions"
      emptyText={versions.length ? "No version matches." : "No past versions yet. MDWN keeps one as you edit."}
      items={items}
      rank={matching}
      onOpenChange={onOpenChange}
      onChoose={(item) => onChoose(item.id)}
    />
  )
}

const matching = (items: readonly PickerItem[], query: string) =>
  items.filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase()))
