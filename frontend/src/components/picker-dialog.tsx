import { useId, useLayoutEffect, useMemo, useState } from "react"

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"

export interface PickerItem {
  id: string
  label: string
  /** A second, quieter line: what tells two items of one label apart. */
  detail?: string
  /** How far in to draw the label, for items that nest. */
  depth?: number
}

interface PickerDialogProps<Item extends PickerItem> {
  open: boolean
  title: string
  description: string
  fieldLabel: string
  placeholder: string
  listLabel: string
  emptyText: string
  items: readonly Item[]
  rank: (items: readonly Item[], query: string) => Item[]
  onOpenChange: (open: boolean) => void
  onChoose: (item: Item) => void
  /** Told what is typed, for a list worked out elsewhere - a search. */
  onQueryChange?: (query: string) => void
  /** A line under the list, such as that it is not everything. */
  note?: string
  /** Where the focus goes when it closes, when not where it came from. */
  finalFocus?: () => HTMLElement | null
}

/**
 * A field over a list, chosen from by typing: the quick switcher and the heading
 * jump are both this. The field is a combobox over a listbox; the arrows move the
 * choice and Enter takes it, while the focus stays in the field so typing never
 * stops.
 */
export function PickerDialog<Item extends PickerItem>(props: PickerDialogProps<Item>) {
  const { open, items, rank, onOpenChange, onChoose } = props
  const [query, setQuery] = useState("")
  const [chosen, setChosen] = useState(0)
  const listId = useId()
  const results = useMemo(() => rank(items, query), [items, query, rank])

  // A fresh start each time it opens: a stale query would hide what the reader
  // is looking for now.
  useLayoutEffect(() => {
    if (!open) return
    setQuery("")
    setChosen(0)
    props.onQueryChange?.("")
  }, [open])

  const choose = (item: Item | undefined) => {
    if (!item) return
    onOpenChange(false)
    onChoose(item)
  }

  const move = (by: number) => {
    if (!results.length) return
    setChosen((index) => (index + by + results.length) % results.length)
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    // Enter that ends a Hangul composition commits the syllable; it is not a choice.
    // WebKit, which draws the native window, reports that Enter with isComposing
    // false and the IME's key code 229, so both are asked.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === "ArrowDown") { event.preventDefault(); move(1) }
    else if (event.key === "ArrowUp") { event.preventDefault(); move(-1) }
    else if (event.key === "Enter") { event.preventDefault(); choose(results[active]) }
  }

  const optionId = (index: number) => `${listId}-${index}`
  const active = Math.min(chosen, results.length - 1)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} finalFocus={props.finalFocus} className="top-24 translate-y-0 gap-2 p-2 sm:max-w-md">
        <DialogTitle className="sr-only">{props.title}</DialogTitle>
        <DialogDescription className="sr-only">{props.description}</DialogDescription>
        <input
          role="combobox"
          aria-label={props.fieldLabel}
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={results.length ? optionId(active) : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          placeholder={props.placeholder}
          className="h-9 w-full min-w-0 border bg-transparent px-2 text-xs outline-none focus-visible:ring-1 focus-visible:ring-ring/50"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setChosen(0); props.onQueryChange?.(event.target.value) }}
          onKeyDown={onKeyDown}
        />
        <ul id={listId} role="listbox" aria-label={props.listLabel} className="max-h-80 overflow-y-auto">
          {results.map((item, index) => (
            <li
              key={item.id}
              id={optionId(index)}
              role="option"
              aria-selected={index === active}
              className="flex cursor-default flex-col px-2 py-1.5 aria-selected:bg-accent aria-selected:text-accent-foreground"
              style={item.depth ? { paddingInlineStart: `${0.5 + item.depth * 0.75}rem` } : undefined}
              onMouseMove={() => setChosen(index)}
              // The press would take the focus out of the field before the click
              // lands; the field keeps it, so typing can carry on if this misses.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(item)}
            >
              <span className="truncate">{item.label}</span>
              {item.detail && <span className="truncate text-[11px] text-muted-foreground">{item.detail}</span>}
            </li>
          ))}
        </ul>
        {!results.length && <p role="status" className="px-2 py-1.5 text-muted-foreground">{props.emptyText}</p>}
        {results.length > 0 && props.note && <p className="px-2 py-1.5 text-[11px] text-muted-foreground">{props.note}</p>}
      </DialogContent>
    </Dialog>
  )
}
