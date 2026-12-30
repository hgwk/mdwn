import { Button } from "@/components/ui/button"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import type { Waiting } from "@/hooks/use-waiting-question"
import type { UnsavedAction } from "@/hooks/use-workspace"
import { focusToReturnTo } from "@/lib/dialog-focus-return"
import { summarizeNames } from "@/lib/display-name"
import { useLastShown } from "@/lib/last-shown"
import { t } from "@/lib/i18n"

interface UnsavedChangesDialogProps {
  action: UnsavedAction | null
  resolving: boolean
  /** The edits on no disk, and whether a recovery copy holds each. */
  unsaved?: readonly Unsaved[]
  onResolve: (choice: "save" | "discard" | "cancel") => void
}

export function UnsavedChangesDialog({ action: asked, resolving, unsaved = [], onResolve }: UnsavedChangesDialogProps) {
  const action = useLastShown(asked)
  const names = action ? summarizeNames(action.documentNames) : ""
  const gone = action?.goneNames ? summarizeNames(action.goneNames) : ""
  const waiting = action?.waiting
  // Escape and the backdrop mean Cancel, as they do in every other prompt here -
  // and, as there, they are ignored while the save this dialog started is still
  // running, so a reader cannot walk away from an operation mid-flight and leave
  // the guard with nobody to answer it.
  const dismiss = (open: boolean) => {
    if (!open && (!resolving || waiting)) onResolve("cancel")
  }
  return (
    <AlertDialog open={Boolean(asked)} onOpenChange={dismiss}>
      {/* The window is locked before a wait is said, which has taken the focus
          from the text by then. */}
      <AlertDialogContent finalFocus={() => focusToReturnTo() ?? true}>
        <AlertDialogHeader>
          <AlertDialogTitle>{waiting ? t("Waiting for the disk") : action?.title}</AlertDialogTitle>
          {/* The names come from the reader, and one long enough is an
              unbreakable run - the shape that pushed the trash prompt's buttons
              off the window. */}
          <AlertDialogDescription className="[overflow-wrap:anywhere]">
            {waiting ? waitingText(waiting, unsaved) : [
              action?.description, names && t("Could not be saved: {names}", { names }),
              gone && t("No longer on disk, so the text here may be the only copy left: {names}", { names: gone }),
            ].filter(Boolean).join(" ")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={waiting ? waiting === "under way" : resolving} render={<Button variant="outline" />} onClick={() => onResolve("cancel")}>{waiting ? t("Stop Waiting") : t("Cancel")}</AlertDialogCancel>
          {!waiting && <><AlertDialogAction disabled={resolving} variant="outline" onClick={() => onResolve("discard")}>{t("Discard")}</AlertDialogAction>
          <AlertDialogAction disabled={resolving} onClick={() => onResolve("save")}>{resolving ? t("Working…") : t("Save")}</AlertDialogAction></>}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** `opening` for words typed for a document that has not come yet: a copy of
    those is enough to go on with. */
interface Unsaved { name: string; kept: boolean; opening?: boolean }

/** What the reader can do, and what is safe if they end MDWN instead. */
function waitingText(waiting: Waiting, unsaved: readonly Unsaved[]): string {
  const names = (kept: boolean) => summarizeNames(unsaved.filter((one) => one.kept === kept).map(({ name }) => name))
  return [
    t("The disk has not answered for several seconds. It may be slow, or a drive that is no longer connected."),
    t(unsaved.length && unsaved.every((one) => one.opening)
      ? "MDWN goes on by itself once it answers, or once a recovery copy has what you typed." : "MDWN goes on by itself once it answers."),
    waiting === "can be called off"
      ? t("Stop Waiting takes you back to your documents. A save already sent may still reach the disk later.")
      : t("What you asked for has begun and cannot be stopped from here. If the disk never answers, only Force Quit ends MDWN."),
    names(true) && t("Not saved, with a recovery copy: {names}.", { names: names(true) }),
    names(false) && t("Not saved, and only in this window: {names}.", { names: names(false) }),
    !unsaved.length && t("Everything you wrote is saved."),
  ].filter(Boolean).join(" ")
}
