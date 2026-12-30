import { useMemo } from "react"

import { PickerDialog } from "@/components/picker-dialog"
import { shortenName, shortenPath } from "@/lib/display-name"
import { recentFirst } from "@/hooks/use-recent-documents"
import { documentsIn, type QuickOpenItem, rankDocuments } from "@/lib/quick-open"
import type { WorkspaceEntry } from "@/types"
import { t } from "@/lib/i18n"

interface QuickOpenDialogProps {
  open: boolean
  entries: readonly WorkspaceEntry[]
  /** Documents shown recently, newest first: offered before anything is typed. */
  recent?: readonly string[]
  onOpenChange: (open: boolean) => void
  onOpen: (path: string) => void
}

type Item = QuickOpenItem & { id: string; label: string; detail?: string }

/** Any document in the workspace by typing part of its name, without reaching
    for the tree. */
export function QuickOpenDialog({ open, entries, recent = [], onOpenChange, onOpen }: QuickOpenDialogProps) {
  const items = useMemo<Item[]>(() => recentFirst(documentsIn(entries), recent).map((item) => ({
    ...item,
    id: item.path,
    label: shortenName(item.name),
    // The folder, which is what tells two notes of one name apart.
    detail: folderOf(item.relative) ? shortenPath(folderOf(item.relative)) : undefined,
  })), [entries, recent])

  return (
    <PickerDialog
      open={open}
      title={t("Quick Open")}
      description={t("Type part of a document's name, then press Enter to open it.")}
      fieldLabel={t("Document name")}
      placeholder={t("Open a document…")}
      listLabel={t("Documents")}
      emptyText={t("No document matches.")}
      items={items}
      rank={rankItems}
      onOpenChange={onOpenChange}
      onChoose={(item) => onOpen(item.path)}
    />
  )
}

const rankItems = (items: readonly Item[], query: string) => rankDocuments(items, query)

function folderOf(relative: string): string {
  const slash = Math.max(relative.lastIndexOf("/"), relative.lastIndexOf("\\"))
  return slash < 0 ? "" : relative.slice(0, slash)
}
