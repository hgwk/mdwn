import { useMemo } from "react"

import { PickerDialog, type PickerItem } from "@/components/picker-dialog"
import { shortenName, shortenPath } from "@/lib/display-name"
import { rankDocuments } from "@/lib/quick-open"
import { pathName } from "@/lib/remap-path"
import { t } from "@/lib/i18n"

interface OpenRecentDialogProps {
  open: boolean
  folders: readonly string[]
  onOpenChange: (open: boolean) => void
  onOpen: (path: string) => void
  onOpenOther: () => void
  onClear: () => void
}

type Item = PickerItem & { name: string; relative: string }

const other: Item = { id: "other", label: t("Open another folder…"), name: "", relative: "" }
const clearing: Item = { id: "clear", label: t("Clear recent folders"), name: "", relative: "" }

/** The folders opened before, by typing part of a name or its path. */
export function OpenRecentDialog({ open, folders, onOpenChange, onOpen, onOpenOther, onClear }: OpenRecentDialogProps) {
  const items = useMemo<Item[]>(() => folders.map((path) => {
    const name = pathName(path)
    return { id: path, label: shortenName(name), detail: shortenPath(path), name, relative: path }
  }), [folders])

  return (
    <PickerDialog
      open={open}
      title={t("Open Recent")}
      description={t("Type part of a folder's name, then press Enter to open it.")}
      fieldLabel={t("Folder name")}
      placeholder={t("Open a recent folder…")}
      listLabel={t("Recent folders")}
      emptyText={folders.length ? t("No folder matches.") : t("No recent folders.")}
      items={items}
      rank={rankFolders}
      onOpenChange={onOpenChange}
      onChoose={(item) => item === other ? onOpenOther() : item === clearing ? onClear() : onOpen(item.id)}
    />
  )
}

/** The two that are not folders are offered only before anything is typed: as a match for what was
    typed, Enter on a name that is not there would empty the list. */
const rankFolders = (items: readonly Item[], query: string) =>
  query || !items.length ? rankDocuments(items, query) : [...items, other, clearing]
