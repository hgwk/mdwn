import { usePaneWidth, type PaneWidth } from "@/hooks/use-pane-width"

// Named for lib/fit-panes, which has to know how narrow the panel may get before
// the document has to give up room instead. Apart from the panel, which is not
// loaded until it is opened.
export const settingsWidthRange = { minimum: 232, maximum: 420 } as const

export function useSettingsPaneWidth(): PaneWidth {
  return usePaneWidth({
    storageKey: "mdwn.settings-width",
    range: settingsWidthRange,
    defaultWidth: () => 288,
    edge: "end",
  })
}
