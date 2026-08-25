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
 * A segmented row rather than a stack of radios, because every choice here has
 * two or three options and reads as one control - the same shape macOS uses for
 * exactly this. Base UI's toggle group carries the selection; the radio role and
 * checked state are set on top of it, because to a reader this is one-of-several
 * rather than a row of independent buttons, and a group of pressed buttons is
 * what a formatting toolbar is.
 *
 * A settings row always has an answer, so a press that would clear the group is
 * ignored rather than leaving the reader with none selected.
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
        value={[value]}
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
            aria-checked={value === option.value}
            aria-pressed={undefined}
            className="flex-col items-start gap-0 px-3 py-1.5 text-xs"
          >
            <span>{option.label}</span>
            {option.detail && (
              <span className="text-[10px] font-normal text-muted-foreground">{option.detail}</span>
            )}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </section>
  )
}
