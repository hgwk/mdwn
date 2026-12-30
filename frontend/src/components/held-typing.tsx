import { useLayoutEffect, useRef } from "react"

import { readerIsAskingToBeInTheDocument } from "@/components/tree-row-focus"
import { picturesIn } from "@/editor/paste-image"
import { pathName } from "@/lib/remap-path"
import { t } from "@/lib/i18n"

interface HeldTypingProps {
  /** What is on its way: a path, or a name while there is no file. */
  path: string
  /** What was typed, once it is there or no longer waited for. */
  onTyped: (text: string) => void
  /** The reader went on in the document still in front. */
  onStay?: () => void
  /** Told what could not be taken for it. */
  onRefused?: (message: string) => void
}

const isText = (element: EventTarget | null) => element instanceof Element && element.closest(".cm-content") !== null

/**
 * Takes what is typed while a document is on its way. The one before stays on
 * screen until then, and the reader who chose another and typed on had their
 * words written into it, and saved. A field of its own, so that a syllable can be
 * composed in it and taken back like anywhere else.
 */
export function HeldTyping({ path, onTyped, onStay, onRefused }: HeldTypingProps) {
  const field = useRef<HTMLTextAreaElement>(null)
  const latest = useRef({ onTyped, onStay })
  latest.current = { onTyped, onStay }

  // Before the next key can come, and gone before the next editor is built,
  // which takes the focus when nothing else has it.
  useLayoutEffect(() => {
    const here = field.current!
    const before = document.activeElement
    const wants = before === document.body || isText(before) || before?.closest("[role=dialog]") || readerIsAskingToBeInTheDocument()
    if (wants) here.focus({ preventScroll: true })
    let waiting = Boolean(latest.current.onStay)
    const press = (event: Event) => {
      if (!waiting || !isText(event.target)) return
      waiting = false
      latest.current.onStay?.()
    }
    // A dialog that closes hands the focus back to the text it came from.
    const back = (event: Event) => { if (waiting && isText(event.target)) here.focus({ preventScroll: true }) }
    document.addEventListener("pointerdown", press, true)
    document.addEventListener("focusin", back, true)
    return () => {
      document.removeEventListener("pointerdown", press, true)
      document.removeEventListener("focusin", back, true)
      // Not into a dialog on its way out, but to the text behind it.
      const from = before === document.body || before?.closest("[role=dialog]") ? here.closest("[role=tabpanel]")?.querySelector(".cm-content") : before
      if (document.activeElement === here && from instanceof HTMLElement) from.focus({ preventScroll: true })
      latest.current.onTyped(here.value)
    }
  }, [])

  return (
    <textarea
      ref={field}
      data-typed-for={path}
      aria-label={t("Text for {name}, which is still opening", { name: pathName(path) })}
      autoComplete="off"
      spellCheck={false}
      tabIndex={-1}
      className="pointer-events-none absolute bottom-0 left-0 h-px w-px resize-none opacity-0"
      // Only words can wait here. A picture is a file beside a document there is none of yet.
      onPaste={(event) => {
        if (picturesIn(event.clipboardData.files).length) {
          onRefused?.(t("The picture was not put into “{name}”, which was still opening. Paste it again once it is open.", { name: pathName(path) }))
        }
      }}
      onKeyDown={(event) => {
        // It indents in the text. From here it would go to a button, which the
        // next space or line break would press.
        if (event.key === "Tab") event.preventDefault()
        if (event.key !== "Escape" || !onStay) return
        event.preventDefault()
        onStay()
      }}
    />
  )
}
