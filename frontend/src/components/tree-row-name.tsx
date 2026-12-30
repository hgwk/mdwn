import { useEffect, useId, useRef, useState } from "react"
import { displayErrorMessage } from "@/lib/go-error-message"
import { t } from "@/lib/i18n"

/** Renaming in place, where the name already is.
 *
 *  A double-click used to open a dialog, and a dialog over this window blurs
 *  everything behind it - a lot of movement for changing a few characters. The
 *  row's own label becomes the field instead, which is what Finder does and what
 *  the reader was already pointing at.
 *
 *  Escape leaves it alone and Enter commits; so does clicking away, because a
 *  field that vanishes on blur without saving loses typing that looked accepted.
 *  The extension is part of the name and is shown, but the selection covers only
 *  the stem, so the common edit needs no cursor work. */
export function TreeRowName({
  name, depth, onCommit, onCancel,
}: {
  name: string
  depth: number
  onCommit: (next: string) => Promise<void>
  onCancel: () => void
}) {
  const field = useRef<HTMLInputElement>(null)
  const submitting = useRef(false)
  const cancelled = useRef(false)
  const refusalId = useId()
  const [refusal, setRefusal] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    const input = field.current
    if (!input) return
    submitting.current = false
    cancelled.current = false
    setPending(false)
    setRefusal(null)
    input.focus()
    const stem = name.replace(/\.(md|markdown)$/i, "")
    input.setSelectionRange(0, stem.length)
  }, [name])

  const commit = async (value: string) => {
    if (submitting.current || cancelled.current) return
    const next = value.trim()
    if (!next || next === name) {
      onCancel()
      return
    }
    submitting.current = true
    setPending(true)
    setRefusal(null)
    try {
      await onCommit(next)
    } catch (cause) {
      setRefusal(displayErrorMessage(cause))
    } finally {
      submitting.current = false
      setPending(false)
    }
  }

  return (
    <>
    <input
      ref={field}
      defaultValue={name}
      aria-label={t("Rename {name}", { name })}
      aria-describedby={refusal ? refusalId : undefined}
      aria-invalid={refusal ? true : undefined}
      aria-busy={pending || undefined}
      name="entry-name"
      autoComplete="off"
      spellCheck={false}
      readOnly={pending}
      className="min-w-0 flex-1 border border-spine/40 bg-background px-1 py-0 font-sans outline-none"
      style={{ marginInlineStart: 10 + depth * 16 }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault()
          void commit(event.currentTarget.value)
        }
        if (event.key === "Escape") {
          event.preventDefault()
          cancelled.current = true
          onCancel()
        }
        event.stopPropagation()
      }}
      onBlur={(event) => void commit(event.currentTarget.value)}
      onInput={() => setRefusal(null)}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    />
    {/* No role: the workspace alert strip carries the same sentence and this row
        is not inside a modal, so the strip is in front of the reader and does the
        announcing. Both being alerts meant a screen reader said the refusal and
        then said it again. This element is what the field points at, so a reader
        who moves away and comes back can still read the reason. */}
    {refusal && <span id={refusalId} className="sr-only">{refusal}</span>}
    </>
  )
}
