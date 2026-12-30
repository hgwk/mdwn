import { type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react"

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
  /** Set while the items still answer an earlier query, for a list worked out
      elsewhere. The keyboard chooses from none of them: Enter waits for the
      items that answer what is typed and takes the first. */
  pending?: boolean
  /** What to open on instead of an empty field, selected so typing replaces it.
      Asked once, as it opens. */
  initialQuery?: () => string
  /** Drawn at the end of the field: what narrows a search. */
  fieldActions?: ReactNode
  /** The dialog's own keys, told first; one it takes is prevented. */
  onKeyDown?: (event: React.KeyboardEvent) => void
  /** Draws an item's label, when not as plain text. */
  renderLabel?: (item: Item) => ReactNode
  /** A line under the list, such as that it is not everything. */
  note?: string
  /** Drawn at the foot, given what takes the choice as Enter in the field does. */
  footer?: (chooseActive: () => void) => ReactNode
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
  // Only the focus that comes with opening: coming back to the window focuses
  // the field again, and must not select what is being typed.
  const selectOnFocus = useRef(false)
  const enterWaiting = useRef(false)
  // Only for a choice the keyboard made: the list stays still under the mouse.
  const showChoice = useRef(false)
  const results = useMemo(() => rank(items, query), [items, query, rank])

  // A fresh start each time it opens: a stale query would hide what the reader
  // is looking for now, unless whoever opens it asks for one.
  useLayoutEffect(() => {
    if (!open) return
    const first = props.initialQuery?.() ?? ""
    selectOnFocus.current = first !== ""
    enterWaiting.current = false
    setQuery(first)
    setChosen(0)
    props.onQueryChange?.(first)
  }, [open])

  const choose = (item: Item | undefined) => {
    if (!item) return
    onOpenChange(false)
    onChoose(item)
  }

  useEffect(() => {
    if (props.pending || !enterWaiting.current) return
    enterWaiting.current = false
    if (open) choose(results[0])
  }, [props.pending, results])

  const move = (by: number) => {
    if (!results.length || props.pending) return
    showChoice.current = true
    setChosen((index) => (index + by + results.length) % results.length)
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    // Enter that ends a Hangul composition commits the syllable; it is not a choice.
    // WebKit, which draws the native window, reports that Enter with isComposing
    // false and the IME's key code 229, so both are asked.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === "ArrowDown") { event.preventDefault(); move(1) }
    else if (event.key === "ArrowUp") { event.preventDefault(); move(-1) }
    else if (event.key === "Enter") {
      event.preventDefault()
      if (props.pending) enterWaiting.current = true
      else choose(results[active])
    }
  }

  const optionId = (index: number) => `${listId}-${index}`
  const active = Math.min(chosen, results.length - 1)
  useLayoutEffect(() => {
    if (!showChoice.current) return
    showChoice.current = false
    document.getElementById(optionId(active))?.scrollIntoView({ block: "nearest" })
  }, [active, results])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} finalFocus={props.finalFocus} onKeyDown={props.onKeyDown} className="top-24 flex max-h-[calc(100%-7rem)] translate-y-0 flex-col gap-2 p-2 sm:max-w-md">
        <DialogTitle className="sr-only">{props.title}</DialogTitle>
        <DialogDescription className="sr-only">{props.description}</DialogDescription>
        <div className="flex shrink-0 items-center gap-1">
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
            className="h-9 min-w-0 flex-1 border bg-transparent px-2 text-xs outline-none focus-visible:ring-1 focus-visible:ring-ring/50"
            value={query}
            onChange={(event) => { enterWaiting.current = false; showChoice.current = true; setQuery(event.target.value); setChosen(0); props.onQueryChange?.(event.target.value) }}
            onFocus={(event) => { if (selectOnFocus.current) event.currentTarget.select(); selectOnFocus.current = false }}
            onKeyDown={onKeyDown}
          />
          {props.fieldActions}
        </div>
        <ul id={listId} role="listbox" aria-label={props.listLabel} aria-busy={props.pending || undefined} className="max-h-80 min-h-0 overflow-y-auto">
          {results.map((item, index) => (
            <li
              key={item.id}
              id={optionId(index)}
              role="option"
              aria-selected={index === active}
              className="group flex cursor-default flex-col px-2 py-1.5 aria-selected:bg-accent aria-selected:text-accent-foreground aria-selected:shadow-[inset_2px_0_0_var(--spine)]"
              style={item.depth ? { paddingInlineStart: `${0.5 + item.depth * 0.75}rem` } : undefined}
              // The list scrolling under a resting pointer sends a move of nothing.
              onMouseMove={(event) => { if (!props.pending && (event.movementX !== 0 || event.movementY !== 0)) setChosen(index) }}
              // The press would take the focus out of the field before the click
              // lands; the field keeps it, so typing can carry on if this misses.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(item)}
            >
              <span className="truncate">{props.renderLabel?.(item) ?? item.label}</span>
              {item.detail && <span className="truncate text-[11px] text-muted-foreground group-aria-selected:text-accent-foreground">{item.detail}</span>}
            </li>
          ))}
        </ul>
        {!results.length && <p role="status" className="px-2 py-1.5 text-muted-foreground">{props.emptyText}</p>}
        {results.length > 0 && props.note && <p className="px-2 py-1.5 text-[11px] text-muted-foreground">{props.note}</p>}
        {props.footer?.(() => choose(results[active]))}
      </DialogContent>
    </Dialog>
  )
}
