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

export function ThemeToggle({ mode, onCycle }: { mode: ThemeMode; onCycle: () => void }) {
  const Icon = icons[mode]
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label={actions[mode]} onClick={onCycle} />}>
        <Icon className="size-3.5" />
      </TooltipTrigger>
      <TooltipContent>{actions[mode]}</TooltipContent>
    </Tooltip>
  )
}
