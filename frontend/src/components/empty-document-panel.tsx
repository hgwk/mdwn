import { useEffect, useRef } from "react"

import { isMac } from "@/lib/platform"
import { shortcutKeys, shortcuts } from "@/lib/shortcuts"
import { t } from "@/lib/i18n"

const keysFor = (command: string) => shortcutKeys(shortcuts.find((entry) => entry.command === command)!, isMac)

/** With no document there is nothing in this panel that can hold the keyboard:
    the editor and the document footer have both gone. Whichever of them had
    focus left it on <body>, so the next Tab started over from the top of the
    window and a screen reader lost its place. The panel takes focus itself, but
    only when nothing else claimed it first - closing a document from the tree
    should leave the reader in the tree. */
const toggleSidebarKeys = keysFor("toggle-sidebar")
const newDocumentKeys = keysFor("new-document")

export function EmptyDocumentPanel({ sidebarOpen, noDocuments = false }: { sidebarOpen: boolean; noDocuments?: boolean }) {
  const host = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (document.activeElement === document.body) host.current?.focus()
  }, [])

  return (
    <div className="grid flex-1 place-items-center">
      <p ref={host} role="note" tabIndex={-1} className="px-6 text-center text-[11px] text-muted-foreground outline-none">
        {noDocuments
          ? t("This folder has no Markdown documents yet · {keys} makes one", { keys: newDocumentKeys })
          : sidebarOpen
          ? t("Choose a document from the sidebar")
          : t("Show the sidebar to choose a document · {keys}", { keys: toggleSidebarKeys })}
      </p>
    </div>
  )
}
