import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { XIcon } from "lucide-react"

import { PaneResizeHandle } from "@/components/pane-resize-handle"
import { SettingsLanguage } from "@/components/settings-language"
import { SettingsCommandLine } from "@/components/settings-command-line"
import { SettingsChoice } from "@/components/settings-choice"
import { Button } from "@/components/ui/button"
import type { PaneWidth } from "@/hooks/use-pane-width"
import { settingsWidthRange } from "@/hooks/use-settings-width"
import { readPicturePlace, storePicturePlace } from "@/editor/picture-place"
import { readSpellcheck, storeSpellcheck } from "@/editor/spellcheck"
import { useLineWidth } from "@/lib/line-width"
import { isMac } from "@/lib/platform"
import { type Comfort, prefersMoreContrast, type ThemeMode } from "@/lib/theme"
import { t } from "@/lib/i18n"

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

/** What the two contrasts measure with the system's Increase Contrast on. */
const contrastRaised = {
  normal: "19.1:1 light · 16.4:1 dark",
  soft: "17.9:1 light · 14.9:1 dark",
}

const inWords = (measured: string) => {
  const [light, , , dark] = measured.split(" ")
  return t("{light} light · {dark} dark", { light, dark })
}

function onContrastChange(changed: () => void) {
  const query = window.matchMedia?.("(prefers-contrast: more)")
  query?.addEventListener("change", changed)
  return () => query?.removeEventListener("change", changed)
}

const findShortcut = isMac ? "\u2318F" : "Ctrl+F"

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
export function SettingsPanel(props: SettingsPanelProps) {
  const { pane, drawnWidth } = props
  const panel = useRef<HTMLElement>(null)
  const [lineWidth, setLineWidth] = useLineWidth()
  const moreContrast = useSyncExternalStore(onContrastChange, prefersMoreContrast)
  const [spelling, setSpelling] = useState(readSpellcheck)
  const [picturePlace, setPicturePlace] = useState(readPicturePlace)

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
      aria-label={t("Settings")}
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
        <h2 className="text-xs font-medium">{t("Settings")}</h2>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("Close settings")}
          onClick={props.onClose}
        >
          <XIcon />
        </Button>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-6 overflow-y-auto px-3 py-4">
        {/* Not every key is on the menu bar - the editor's usual editing ones
            are not - so this claims it only for the commands. */}
        <p className="text-[11px] leading-5 text-muted-foreground">
          {t("What MDWN remembers between sessions. The commands MDWN adds are on the menu bar, beside the shortcut that runs them. The editor answers the usual editing keys as well, and {keys} for find and replace.", { keys: findShortcut })}
        </p>

        {/* First, for whoever cannot read the rest. */}
        <SettingsLanguage />

        <SettingsChoice
          label={t("Theme")}
          hint={t("Following the system keeps the window near the brightness of the room, which is the largest thing you can do for reading comfort.")}
          value={props.themeMode}
          onChange={props.onThemeMode}
          options={[
            { value: "system", label: t("Follow the system") },
            { value: "light", label: t("Light") },
            { value: "dark", label: t("Dark") },
          ]}
        />
        <SettingsChoice
          label={t("Contrast")}
          hint={t("Softer eases the glare of text against its background, on either theme. Both settings stay well inside what is legible.")}
          value={props.comfort}
          onChange={props.onComfort}
          options={[
            { value: "normal", label: t("Normal"), detail: inWords(moreContrast ? contrastRaised.normal : "16.4:1 light · 14.2:1 dark") },
            { value: "soft", label: t("Softer"), detail: inWords(moreContrast ? contrastRaised.soft : "12.6:1 light · 10.6:1 dark") },
          ]}
        />

        <SettingsChoice
          label={t("Line width")}
          hint={t("A readable column keeps the eye's way back to the next line short. Filling the pane suits wide tables and long code.")}
          value={lineWidth}
          onChange={setLineWidth}
          options={[
            { value: "readable", label: t("Readable column") },
            { value: "full", label: t("Fill the pane") },
          ]}
        />

        <SettingsChoice
          label={t("Spelling")}
          hint={t("The system's spelling check underlines words it does not know. Names, paths and code are underlined too, which is why it starts off.")}
          value={spelling ? "check" : "off"}
          onChange={(value) => { setSpelling(value === "check"); storeSpellcheck(value === "check") }}
          options={[
            { value: "off", label: t("Don't check") },
            { value: "check", label: t("Check spelling") },
          ]}
        />

        <SettingsChoice
          label={t("Pasted pictures")}
          hint={t("Where a picture pasted or dropped into a document is saved. The folder is made beside the document the first time it is needed.")}
          value={picturePlace}
          onChange={(place) => { setPicturePlace(place); storePicturePlace(place) }}
          options={[
            { value: "beside", label: t("Beside the document") },
            { value: "assets", label: t("In an assets folder") },
          ]}
        />

        <SettingsCommandLine />

        {/* Said once, here, rather than only when a reader runs into it. */}
        <section className="grid gap-2">
          <h3 className="text-xs font-medium">{t("What MDWN leaves alone")}</h3>
          <ul className="grid gap-1 text-[11px] leading-5 text-muted-foreground">
            <li>{t("Symbolic links are neither shown nor followed. The footer counts the ones it passed over.")}</li>
            <li>
              {t("Anything whose name begins with a dot is left where it is: not shown, not counted, and a folder like .git is not looked inside. It is also not a name MDWN will create.")}
            </li>
            <li>
              {t("A document larger than 64 MB is not opened. Below that limit size still costs: a twenty megabyte document pauses for about three seconds at a time while it is edited.")}
            </li>
            <li>{t("Files that are not UTF-8 text are refused rather than rewritten.")}</li>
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
        label={t("Resize settings")}
        edge="end"
        width={drawnWidth}
        range={{ minimum: settingsWidthRange.minimum, maximum: props.widthMaximum }}
        onPointerDown={pane.beginResize}
        onResizeBy={pane.adjust}
        onReset={pane.reset}
      />
    </aside>
  )
}
