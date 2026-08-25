import { useId } from "react"

interface SettingsChoiceProps<T extends string> {
  label: string
  hint: string
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string; detail?: string }[]
}

/** A named group of radios. Radios rather than a select because the choices are
    few and each one carries a line of its own worth reading - a closed list hides
    exactly that. */
export function SettingsChoice<T extends string>(
  { label, hint, value, onChange, options }: SettingsChoiceProps<T>,
) {
  const name = useId()
  const hintId = useId()
  return (
    <fieldset className="grid gap-2">
      <legend className="text-xs font-medium">{label}</legend>
      <p id={hintId} className="text-[11px] leading-5 text-muted-foreground">{hint}</p>
      <div className="grid gap-1" role="radiogroup" aria-label={label} aria-describedby={hintId}>
        {options.map((option) => (
          <label key={option.value} className="flex items-center gap-2 text-xs">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="size-3 shrink-0 accent-spine"
            />
            <span>{option.label}</span>
            {option.detail && <span className="text-[11px] text-muted-foreground">{option.detail}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
