import { useEffect, useRef, useState } from "react"
import { XIcon } from "lucide-react"

import { PaneResizeHandle } from "@/components/pane-resize-handle"
import { SettingsChoice } from "@/components/settings-choice"
import { Button } from "@/components/ui/button"
import { usePaneWidth, type PaneWidth } from "@/hooks/use-pane-width"
import { readSpellcheck, storeSpellcheck } from "@/editor/spellcheck"
import { useLineWidth } from "@/lib/line-width"
import { isMac } from "@/lib/platform"
import type { Comfort, ThemeMode } from "@/lib/theme"

interface SettingsPanelProps {
  /** The widest the panel can be drawn right now, which the room decides. */
  widthMaximum: number
  /** Bumped every time the reader asks for settings. The panel takes the focus
      again when it changes, so Cmd-comma on an already open panel brings them
      back to it the way it brings a settings window forward on a Mac. */
  focusNonce: number
  onClose: () => void
  themeMode: ThemeMode
  onThemeMode: (mode: ThemeMode) => void
  comfort: Comfort
  onComfort: (comfort: Comfort) => void
  /** Supplied by the caller rather than held here, because fitting the panes
      around the document needs both widths at once - see lib/fit-panes. */
  pane: PaneWidth
  /** What the panel is actually drawn at, which is its remembered width unless
      there is not room for it. The separator still announces the remembered one:
      that is what the reader set and what comes back in a larger window. */
  drawnWidth: number
}

// Named for lib/fit-panes, which has to know how narrow this panel may get
// before the document has to give up room instead.
export const settingsWidthRange = { minimum: 232, maximum: 420 } as const

/**
 * The three things MDWN remembers about how it looks, and the three it will not
 * do, in a panel beside the document rather than a dialog over it.
 *
 * Every setting here changes how text looks, and a dialog covers the one thing
 * the reader is judging the change by. Against the edge of the window the
 * document stays in view, so picking a contrast is a matter of looking at the
 * page rather than of choosing and then finding out.
 *
 * Not a dialog also means it takes no commands away: with the settings up, every
 * shortcut still means what it means. That is why it is not listed among the
 * things `aModalIsOpen` counts.
 *
 * It yields when there is not room for it rather than holding its width: at the
 * smallest window MDWN allows and a sidebar dragged to its widest, the two panes
 * asked for 840px of 760 and this one ran off the edge with its close button,
 * leaving a reader with a mouse no way out of a panel they could only half see.
 * The floor it stops at is below what the widest sidebar can leave it, so it can
 * always be read whole.
 *
 * Kept apart from the theme rather than folded into that list, because the
 * strongest finding on reading comfort is that a screen should sit near the
 * brightness of the room, which following the system already does. One list would
 * make the reader choose between softer and matching the room.
 */
export function useSettingsPaneWidth(): PaneWidth {
  return usePaneWidth({
    storageKey: "mdwn.settings-width",
    range: settingsWidthRange,
    defaultWidth: 288,
    edge: "end",
  })
}

const findShortcut = isMac ? "\u2318F" : "Ctrl+F"

export function SettingsPanel(props: SettingsPanelProps) {
  const { pane, drawnWidth } = props
  const panel = useRef<HTMLElement>(null)
  const [lineWidth, setLineWidth] = useLineWidth()
  const [spelling, setSpelling] = useState(readSpellcheck)

  // Handed back on the way out, because a panel that closes and leaves the focus
  // nowhere puts the reader at the top of the window. Remembered once, on the way
  // in, so asking for settings again later still returns them to where they were
  // before any of it.
  useEffect(() => {
    const returnTo = document.activeElement
    return () => {
      if (returnTo instanceof HTMLElement && returnTo.isConnected) returnTo.focus()
    }
  }, [])

  // Opened from the menu bar, so the reader's focus is wherever they left it and
  // the only way in would otherwise be to tab past the whole tree and document.
  useEffect(() => {
    panel.current?.focus()
  }, [props.focusNonce])

  return (
    <aside
      ref={panel}
      aria-label="Settings"
      tabIndex={-1}
      style={{ width: drawnWidth }}
      className="mdwn-settings relative flex min-w-[232px] flex-col border-s bg-sidebar font-sans text-sidebar-foreground outline-none"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return
        event.stopPropagation()
        props.onClose()
      }}
    >
      <header className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <h2 className="text-xs font-medium">Settings</h2>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Close settings"
          onClick={props.onClose}
        >
          <XIcon />
        </Button>
      </header>

      <div className="grid min-h-0 flex-1 content-start gap-6 overflow-y-auto px-3 py-4">
        {/* It said every shortcut MDWN answers is on the menu bar. Two are not,
            and neither is in the manifest the menus are built from: the editor
            answers the find shortcut below, and Delete on a focused tab closes
            it. A reader who looked on the menu bar for search would have found
            no Find anywhere and concluded there was none. */}
        <p className="text-[11px] leading-5 text-muted-foreground">
          What MDWN remembers between sessions. The commands MDWN adds are on the menu bar, beside the shortcut that runs them.
          The editor answers the usual editing keys as well, and {findShortcut} for find and replace.
        </p>

        <SettingsChoice
          label="Theme"
          hint="Following the system keeps the window near the brightness of the room, which is the largest thing you can do for reading comfort."
          value={props.themeMode}
          onChange={props.onThemeMode}
          options={[
            { value: "system", label: "Follow the system" },
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]}
        />
        <SettingsChoice
          label="Contrast"
          hint="Softer eases the glare of text against its background, on either theme. Both settings stay well inside what is legible."
          value={props.comfort}
          onChange={props.onComfort}
          options={[
            { value: "normal", label: "Normal", detail: "16.4:1 light · 14.2:1 dark" },
            { value: "soft", label: "Softer", detail: "12.6:1 light · 10.6:1 dark" },
          ]}
        />

        <SettingsChoice
          label="Line width"
          hint="A readable column keeps the eye's way back to the next line short. Filling the pane suits wide tables and long code."
          value={lineWidth}
          onChange={setLineWidth}
          options={[
            { value: "readable", label: "Readable column" },
            { value: "full", label: "Fill the pane" },
          ]}
        />

        <SettingsChoice
          label="Spelling"
          hint="The system's spelling check underlines words it does not know. Names, paths and code are underlined too, which is why it starts off."
          value={spelling ? "check" : "off"}
          onChange={(value) => { setSpelling(value === "check"); storeSpellcheck(value === "check") }}
          options={[
            { value: "off", label: "Don't check" },
            { value: "check", label: "Check spelling" },
          ]}
        />

        {/* Said once, here, rather than only when a reader runs into it. */}
        <section className="grid gap-2">
          <h3 className="text-xs font-medium">What MDWN leaves alone</h3>
          <ul className="grid gap-1 text-[11px] leading-5 text-muted-foreground">
            <li>Symbolic links are neither shown nor followed. The footer counts the ones it passed over.</li>
            <li>
              Anything whose name begins with a dot is left where it is: not shown, not counted, and a
              folder like .git is not looked inside. It is also not a name MDWN will create.
            </li>
            <li>
              A document larger than 64 MB is not opened.
              Below that limit size still costs: a twenty megabyte document pauses for about three
              seconds at a time while it is edited.
            </li>
            <li>Files that are not UTF-8 text are refused rather than rewritten.</li>
          </ul>
        </section>
      </div>

      {/* The separator announces what the panel is, not what it is remembered
          as. The sidebar's announces the width it is drawn at, and this one
          announced the remembered number while being drawn narrower - measured
          at 760 wide, 208 against 300. Its sibling test says why: the announced
          value and the real width come from one place. The range stays what the
          reader may set. */}
      <PaneResizeHandle
        label="Resize settings"
        edge="end"
        width={drawnWidth}
        range={{ minimum: settingsWidthRange.minimum, maximum: props.widthMaximum }}
        onPointerDown={pane.beginResize}
        onResizeBy={pane.adjust}
      />
    </aside>
  )
}
