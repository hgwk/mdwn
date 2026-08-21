import { useEffect, useRef } from "react"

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
  onCommit: (next: string) => void
  onCancel: () => void
}) {
  const field = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const input = field.current
    if (!input) return
    input.focus()
    const stem = name.replace(/\.(md|markdown)$/i, "")
    input.setSelectionRange(0, stem.length)
  }, [name])

  const commit = (value: string) => {
    const next = value.trim()
    if (!next || next === name) {
      onCancel()
      return
    }
    onCommit(next)
  }

  return (
    <input
      ref={field}
      defaultValue={name}
      aria-label={`Rename ${name}`}
      spellCheck={false}
      className="min-w-0 flex-1 border border-spine/40 bg-background px-1 py-0 font-sans outline-none"
      style={{ marginInlineStart: 10 + depth * 16 }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault()
          commit(event.currentTarget.value)
        }
        if (event.key === "Escape") {
          event.preventDefault()
          onCancel()
        }
        event.stopPropagation()
      }}
      onBlur={(event) => commit(event.currentTarget.value)}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    />
  )
}
