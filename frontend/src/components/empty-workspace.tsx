import { useId } from "react"

import { Button } from "@/components/ui/button"
import { useFocusWhileWorking } from "@/lib/field-refusal"
import { Wordmark } from "@/components/wordmark"
import { shortenPath } from "@/lib/display-name"
import { isMac } from "@/lib/platform"
import { pathName } from "@/lib/remap-path"
import { t } from "@/lib/i18n"

interface EmptyWorkspaceProps {
  busy: boolean
  error: string | null
  recentName?: string | null
  /** Folders opened before, newest first. */
  recentFolders?: readonly string[]
  onOpen: () => Promise<void>
  onOpenRecent?: (path: string) => Promise<void>
  onRetryRecent?: () => Promise<void>
}

const openShortcut = isMac ? "⌘O" : "Ctrl+O"

export function EmptyWorkspace({ busy, error, recentName, recentFolders = [], onOpen, onOpenRecent, onRetryRecent }: EmptyWorkspaceProps) {
  const openShortcutId = useId()
  const recentHeadingId = useId()
  // Disabled while the attempt runs. Reopening a folder that is still not there
  // leaves this screen up, and there is almost nothing else on it to tab to.
  const retryRecent = useFocusWhileWorking<HTMLButtonElement>(busy)
  // The same for the button beside it, which was left out. It is the one on the
  // very first screen a reader sees and the one most of them press, and opening
  // is not always quick: measured with a home directory as the workspace, the
  // scan walked 113,066 folders to a depth of 24 and took 21.4 seconds. Not
  // covered by a test - jsdom leaves the focus on a button after disabling it,
  // so an assertion about it cannot fail either way; the hazard is the one
  // field-refusal records having measured twice in the running app.
  const openFolder = useFocusWhileWorking<HTMLButtonElement>(busy)
  return (
    <main className="relative h-full min-w-0 flex-1 overflow-y-auto bg-background text-foreground">
      {/* A frameless macOS window has no title bar, so the only thing that moves
          it is a region declaring --wails-draggable: drag. The app header is that
          region, and it only exists once a workspace is open, which left the very
          first window a reader sees unable to be moved or double-click zoomed.
          Overlaid rather than laid out, so it does not shift the content, and at
          the header's height so the traffic lights have their usual strip. */}
      <div aria-hidden className="drag-region absolute inset-x-0 top-0 h-13" />
      {/* Top-left rather than centred: the spine on this block then reads as
          the window's own left edge. It starts below the strip so it never
          collides with the traffic lights sitting in that corner. */}
      <section className="max-w-md px-10 pt-20">
        <div>
          {/* The drawn lettering carries the name; the name itself stays for a
              reader who cannot see it, so the heading is still called MDWN. */}
          <h1>
            <Wordmark className="h-9" />
            <span className="sr-only">MDWN</span>
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {t("Open a folder to edit the Markdown documents inside it. They stay plain files on disk, where other apps can open them too.")}
          </p>
        </div>
      {/* Words, not a block. A filled button with an icon was the loudest thing
          in an interface that is otherwise two inks and no boxes, and it sat on
          the one screen that has nothing else on it. With no padding the label
          starts on the same left edge as the heading and the sentence above it,
          so the whole screen is one column of text. */}
        <div className="mt-7 flex flex-wrap items-baseline gap-4">
          <Button variant="link" size="sm" className="h-auto px-0 font-medium" ref={openFolder} onClick={() => void onOpen()} disabled={busy} aria-describedby={openShortcutId}>
            {busy ? t("Opening…") : t("Open folder")}
          </Button>
          {/* Beside the control it belongs to, and named by it rather than only
              placed next to it. The hint used to be this row's last child, so
              the Retry button appearing between the two left "⌘O" reading as
              Retry's shortcut - and ⌘O opens the picker rather than retrying the
              folder that just failed. */}
          <span id={openShortcutId} className="text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
            {openShortcut}
          </span>
          {recentName && onRetryRecent && (
            <Button variant="link" size="sm" className="h-auto min-w-0 max-w-full px-0 text-muted-foreground" ref={retryRecent} onClick={() => void onRetryRecent()} disabled={busy}>
              <span className="truncate">{t("Retry {name}", { name: recentName })}</span>
            </Button>
          )}
        </div>
        {recentFolders.length > 0 && onOpenRecent && (
          <section aria-labelledby={recentHeadingId} className="mt-9">
            <h2 id={recentHeadingId} className="text-[10px] uppercase tracking-[0.1em] text-muted-foreground">{t("Recent")}</h2>
            <ul aria-label={t("Recent folders")} className="mt-2.5 flex flex-col gap-1.5">
              {recentFolders.slice(0, 5).map((path) => (
                <li key={path} className="flex min-w-0 items-baseline gap-2">
                  <Button variant="link" size="sm" className="h-auto min-w-0 px-0" onClick={() => void onOpenRecent(path)} disabled={busy}>
                    <span className="truncate">{pathName(path)}</span>
                  </Button>
                  <span className="min-w-0 truncate text-[11px] text-muted-foreground" title={path}>{shortenPath(path)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {/* The label on a disabled button is not announced, and the wait behind it
            can be long - 21.4 seconds measured on a home directory. Said the way
            the save strip says its own, out of the way of the eye. */}
        {busy && (
          <span role="status" aria-live="polite" className="sr-only">
            {t("Opening the folder.")}
          </span>
        )}
        {error && (
          <p role="alert" className="mt-5 flex items-start gap-2 text-xs leading-5 text-destructive">
            <span aria-hidden className="mt-1.5 size-1.5 shrink-0 bg-destructive" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{error}</span>
          </p>
        )}
      </section>
    </main>
  )
}
