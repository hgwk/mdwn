import { useId } from "react"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

interface SettingsChoiceProps<T extends string> {
  label: string
  hint: string
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string; detail?: string }[]
}

/**
 * One row of a settings page: a named choice, a line saying what it is for, and
 * the options side by side.
 *
 * One control rather than a row of independent buttons: Base UI's toggle group
 * carries the selection, and the radio role and checked state are set on top of
 * it, because to a reader this is one-of-several and a group of pressed buttons
 * is what a formatting toolbar is.
 *
 * The chosen option is marked with the sidebar accent and a spine down its
 * leading edge, which is how this app marks the document you have open. The
 * shared toggle paints its chosen item with --muted, picked against the document
 * background; on this panel's sidebar surface the two are five units apart and
 * measured as invisible in the running app.
 *
 * Stacked rather than side by side. Side by side was right in the dialog this
 * page used to be, and wrong the moment it moved into a panel: three options
 * with real words in them measured 293px against a 288px panel, and the last of
 * every group was cut off at the edge. A column fits at any width the panel can
 * be dragged to, and it leaves room for what an option costs to sit beside its
 * name rather than under it.
 *
 * A settings row always has an answer, so a press that would clear the group is
 * ignored rather than leaving the reader with none selected.
 *
 * The choice follows the focus. An arrow key moves the focus along a toggle
 * group without moving what is selected, which is right for a toolbar and wrong
 * for a radiogroup - and a reader who cannot see the outline would arrow to an
 * option, hear it announced as not checked, and have to press space to mean it.
 * Reading the option off whatever received the focus keeps the two together
 * without reimplementing the navigation itself, so arrows, Home and End all
 * behave the same way. Only once the reader is inside the row, though: the
 * dialog lands the focus on the first option when it opens, and following that
 * would set a reader's theme back to the system for opening the page to look
 * at it.
 */
export function SettingsChoice<T extends string>(
  { label, hint, value, onChange, options }: SettingsChoiceProps<T>,
) {
  const hintId = useId()
  return (
    <section className="grid gap-2">
      <h3 className="text-xs font-medium">{label}</h3>
      <p id={hintId} className="text-[11px] leading-5 text-muted-foreground">{hint}</p>
      <ToggleGroup
        role="radiogroup"
        aria-label={label}
        aria-describedby={hintId}
        variant="outline"
        size="sm"
        orientation="vertical"
        aria-orientation="vertical"
        className="w-full"
        value={[value]}
        onFocus={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) return
          const focused = (event.target as HTMLElement).getAttribute("data-choice")
          if (focused && focused !== value) onChange(focused as T)
        }}
        onValueChange={(next: string[]) => {
          const [chosen] = next
          if (chosen) onChange(chosen as T)
        }}
      >
        {options.map((option) => (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            role="radio"
            data-choice={option.value}
            aria-checked={value === option.value}
            aria-pressed={undefined}
            className="w-full justify-between gap-3 px-3 text-xs data-pressed:bg-sidebar-accent data-pressed:shadow-[inset_2px_0_0_var(--spine)]"
          >
            <span className="truncate">{option.label}</span>
            {option.detail && (
              <span className="shrink-0 text-[10px] font-normal text-muted-foreground">{option.detail}</span>
            )}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </section>
  )
}
