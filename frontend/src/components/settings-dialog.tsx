import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { SettingsChoice } from "@/components/settings-choice"
import type { EditorMode } from "@/hooks/use-editor-mode"
import { isMac } from "@/lib/platform"
import { shortcutKeys, shortcuts } from "@/lib/shortcuts"
import type { Comfort, ThemeMode } from "@/lib/theme"

interface SettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  themeMode: ThemeMode
  onThemeMode: (mode: ThemeMode) => void
  comfort: Comfort
  onComfort: (comfort: Comfort) => void
  editorMode: EditorMode
  onEditorMode: (mode: EditorMode) => void
}

/**
 * The three things MDWN remembers about how it looks, and the two it will not do.
 *
 * Nothing here was hidden before - the theme and the view both have a toggle in
 * the footer. Contrast is what needed a page: a fourth and fifth state cannot go
 * on a control the reader cycles through, because finding one means passing the
 * others.
 *
 * Kept apart from the theme rather than folded into that list, because the
 * strongest finding on reading comfort is that a screen should sit near the
 * brightness of the room, which following the system already does. One list would
 * make the reader choose between softer and matching the room.
 */
export function SettingsDialog(props: SettingsDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>What MDWN remembers between sessions.</DialogDescription>
        </DialogHeader>

        <div className="my-5 grid gap-6">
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
            label="Documents open in"
            hint="The footer switches the document in front of you; this is where the next one starts."
            value={props.editorMode}
            onChange={props.onEditorMode}
            options={[
              { value: "source", label: "Markdown source" },
              { value: "formatted", label: "Formatted preview" },
            ]}
          />

          <section className="grid gap-2">
            <h3 className="text-xs font-medium">Keyboard</h3>
            <p className="text-[11px] leading-5 text-muted-foreground">
              Also shown by holding {isMac ? "⌘" : "Ctrl"} for a moment.
            </p>
            <dl className="grid gap-1 text-[11px]">
              {shortcuts.map((shortcut) => (
                <div key={shortcut.command} className="flex items-center justify-between gap-4">
                  <dt className="min-w-0 truncate">{shortcut.label}</dt>
                  <dd className="shrink-0 text-muted-foreground">{shortcutKeys(shortcut, isMac)}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Said once, here, rather than only when a reader runs into it. */}
          <section className="grid gap-2">
            <h3 className="text-xs font-medium">What MDWN leaves alone</h3>
            <ul className="grid gap-1 text-[11px] leading-5 text-muted-foreground">
              <li>Symbolic links are neither shown nor followed. The footer counts the ones it passed over.</li>
              <li>A document larger than 64 MB is not opened, and the formatted view stops at 512 KB.</li>
              <li>Files that are not UTF-8 text are refused rather than rewritten.</li>
            </ul>
          </section>
        </div>

        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Done</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
