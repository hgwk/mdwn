import type { KeyboardEvent } from "react"

import { Toggle } from "@/components/ui/toggle"
import type { MatchOptions } from "@/lib/marked-text"
import { isMac } from "@/lib/platform"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"

/** The keys are VS Code's and Zed's. */
const choices = [
  { option: "matchCase", label: t("Match Case"), mark: "Aa", code: "KeyC", key: "C" },
  { option: "wholeWord", label: t("Match Whole Word"), mark: "ab", code: "KeyW", key: "W" },
] as const

const toggled = (options: MatchOptions, option: keyof MatchOptions) => ({ ...options, [option]: !options[option] })

/** Turns an option on or off for its key. Read by where the key sits: Option
    types another character on the Mac, and a Hangul layout a consonant. */
export function onSearchOptionKey(event: KeyboardEvent, options: MatchOptions, onChange: (next: MatchOptions) => void) {
  const { altKey, metaKey, ctrlKey, shiftKey, code, repeat } = event.nativeEvent
  if (!altKey || shiftKey || metaKey !== isMac || ctrlKey) return
  const choice = choices.find((each) => each.code === code)
  if (!choice) return
  event.preventDefault()
  if (!repeat) onChange(toggled(options, choice.option))
}

export function SearchOptionToggles({ options, onChange }: { options: MatchOptions; onChange: (next: MatchOptions) => void }) {
  return choices.map(({ option, label, mark, key }) => (
    <Toggle
      key={option}
      size="lg"
      aria-label={label}
      title={`${label} (${isMac ? `⌥⌘${key}` : `Alt+${key}`})`}
      className={cn(
        "border border-transparent px-1.5 text-muted-foreground aria-pressed:border-foreground/60 aria-pressed:text-foreground",
        option === "wholeWord" && "underline underline-offset-4",
      )}
      pressed={options[option]}
      // The press leaves the focus in the field, so typing carries on.
      onMouseDown={(event) => event.preventDefault()}
      onPressedChange={() => onChange(toggled(options, option))}
    >
      {mark}
    </Toggle>
  ))
}
