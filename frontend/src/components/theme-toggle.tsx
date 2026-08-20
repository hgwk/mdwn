import { Monitor, Moon, Sun } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { ThemeMode } from "@/lib/theme"

const icons = { system: Monitor, light: Sun, dark: Moon }
const actions: Record<ThemeMode, string> = {
  system: "Switch to the light theme",
  light: "Switch to the dark theme",
  dark: "Follow the system theme",
}

// The icon says which mode you are in and the action says where a click goes, so
// the two never say the same thing. A reader who cannot see the icon gets only
// the accessible name, and this is the app's one theme control - so the name
// carries both.
const states: Record<ThemeMode, string> = {
  system: "Following the system theme.",
  light: "Light theme.",
  dark: "Dark theme.",
}

export function ThemeToggle({ mode, onCycle }: { mode: ThemeMode; onCycle: () => void }) {
  const Icon = icons[mode]
  const name = `${states[mode]} ${actions[mode]}.`
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label={name} onClick={onCycle} />}>
        <Icon className="size-3.5" />
      </TooltipTrigger>
      <TooltipContent>{name}</TooltipContent>
    </Tooltip>
  )
}
