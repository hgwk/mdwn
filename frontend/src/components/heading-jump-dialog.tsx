import { useMemo } from "react"

import { PickerDialog } from "@/components/picker-dialog"
import { headingsIn } from "@/lib/headings"
import { rankDocuments } from "@/lib/quick-open"
import { t } from "@/lib/i18n"

interface HeadingJumpDialogProps {
  open: boolean
  content: string
  onOpenChange: (open: boolean) => void
  onJump: (line: number) => void
  finalFocus?: () => HTMLElement | null
}

/** Any heading in the document by typing part of it: the outline, reached from
    the keyboard without leaving the text. Unfiltered, it is every heading in
    order, indented by level. */
export function HeadingJumpDialog({ open, content, onOpenChange, onJump, finalFocus }: HeadingJumpDialogProps) {
  // Read only while open: scanning a long document on every keystroke for a
  // list nobody is looking at would be waste.
  const items = useMemo(() => (open ? headingsIn(content) : []).map((heading) => ({
    id: String(heading.line),
    label: heading.text || t("(empty heading)"),
    name: heading.text,
    relative: heading.text,
    depth: heading.level - 1,
    line: heading.line,
  })), [open, content])

  return (
    <PickerDialog
      open={open}
      title={t("Go to Heading")}
      description={t("Type part of a heading, then press Enter to move to it.")}
      fieldLabel={t("Heading")}
      placeholder={t("Go to a heading…")}
      listLabel={t("Headings")}
      emptyText={items.length ? t("No heading matches.") : t("This document has no headings.")}
      items={items}
      rank={rankAll}
      onOpenChange={onOpenChange}
      onChoose={(item) => onJump(item.line)}
      finalFocus={finalFocus}
    />
  )
}

// Every heading, not the switcher's first fifty: a long document's outline is
// the point.
const rankAll = <Item extends { name: string; relative: string }>(items: readonly Item[], query: string) =>
  rankDocuments(items, query, Number.POSITIVE_INFINITY)
