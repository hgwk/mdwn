import { useEffect, useId, useRef, useState } from "react"

import { ShowCharacterPalette } from "../../wailsjs/go/main/App"
import { displayErrorMessage } from "@/lib/go-error-message"
import { lastGrapheme } from "@/lib/grapheme"
import { t } from "@/lib/i18n"

/** Choosing a folder's icon where the folder is.
 *
 *  A dialog was the first answer and it was heavier than what it asks for: a
 *  whole sheet over the window to receive one character. The system palette does
 *  not hand a value back - it types into whatever has keyboard focus - so a field
 *  is what it needs, and the field can be the row itself, which is where renaming
 *  already happens. Control + Command + Space opens the palette too, so the field
 *  works whether or not this asked for it.
 *
 *  One pick is the whole interaction, so it commits on the character rather than
 *  waiting for a button: a wrong pick costs one menu item, Reset Icon, which is
 *  cheaper than a confirmation on every right one.
 *
 *  Escape and blur both close without setting anything. The rename field commits
 *  on blur because losing typing would hurt; here there is nothing to lose, and
 *  committing on blur would fire if the palette ever took the focus for itself. */
export function TreeRowIcon({
  name, depth, onCommit, onCancel,
}: {
  name: string
  depth: number
  onCommit: (icon: string) => Promise<void>
  onCancel: () => void
}) {
  const field = useRef<HTMLInputElement>(null)
  const busy = useRef(false)
  const refusalId = useId()
  const [refusal, setRefusal] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    field.current?.focus()
    // After the field has taken focus, so the pick lands in it.
    const opening = window.setTimeout(() => void ShowCharacterPalette(), 120)
    return () => window.clearTimeout(opening)
  }, [])

  const set = async (raw: string) => {
    const icon = lastGrapheme(raw).trim()
    if (!icon || busy.current) return
    busy.current = true
    setPending(true)
    setRefusal(null)
    try {
      await onCommit(icon)
    } catch (cause) {
      setRefusal(displayErrorMessage(cause))
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  return (
    <>
      <input
        ref={field}
        aria-label={t("Icon for {name}", { name })}
        aria-describedby={refusal ? refusalId : undefined}
        aria-invalid={refusal ? true : undefined}
        aria-busy={pending || undefined}
        name="folder-icon"
        autoComplete="off"
        spellCheck={false}
        readOnly={pending}
        placeholder="🙂"
        className="min-w-0 flex-1 border border-spine/40 bg-background px-1 py-0 font-sans outline-none"
        style={{ marginInlineStart: 10 + depth * 16 }}
        onChange={(event) => void set(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault()
            onCancel()
          }
          event.stopPropagation()
        }}
        onBlur={() => { if (!busy.current) onCancel() }}
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
      />
      {/* No role: the workspace alert strip carries the same sentence and this row
          is not inside a modal, so the strip does the announcing. Both being
          alerts meant a screen reader said the refusal and then said it again. */}
      {refusal && <span id={refusalId} className="sr-only">{refusal}</span>}
    </>
  )
}
