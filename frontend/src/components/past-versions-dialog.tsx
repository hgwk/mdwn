import { useMemo } from "react"

import type { versions } from "../../wailsjs/go/models"
import { PickerDialog, type PickerItem } from "@/components/picker-dialog"
import { versionTime } from "@/lib/version-time"
import { t } from "@/lib/i18n"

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
      title={t("Past Versions")}
      description={t("Choose a version to see it beside the text of now.")}
      fieldLabel={t("Date or time")}
      placeholder={t("Compare with a past version…")}
      listLabel={t("Past versions")}
      emptyText={versions.length ? t("No version matches.") : t("No past versions yet. MDWN keeps one as you edit.")}
      items={items}
      rank={matching}
      onOpenChange={onOpenChange}
      onChoose={(item) => onChoose(item.id)}
    />
  )
}

const matching = (items: readonly PickerItem[], query: string) =>
  items.filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase()))
