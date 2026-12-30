import { shortenName } from "@/lib/display-name"
import { displayErrorMessage, rawErrorMessage } from "@/lib/go-error-message"
import { pathName } from "@/lib/remap-path"
import { t } from "@/lib/i18n"

const unavailable = "workspace folder is unavailable"

/** Where a folder lives on a drive that can be unplugged or a share that can
    drop: a folder there that cannot be found may well come back. */
const mountRoots = /^(?:\/Volumes\/|\/media\/|\/mnt\/|\/run\/media\/|\\\\|[A-BD-Za-bd-z]:[\\/])/

export function isUnavailableWorkspaceError(cause: unknown): boolean {
  return rawErrorMessage(cause).toLowerCase().startsWith(unavailable)
}

/** Whether a remembered folder that cannot be found is worth trying again at the
    next launch. One that was deleted is not, and asking about it at every launch
    was what the first screen did - with the backend's own words. */
export function mayComeBack(path: string): boolean {
  return mountRoots.test(path)
}

/** What choosing a recent folder says when the folder is not there. */
export function goneFolderMessage(path: string): string {
  const name = shortenName(pathName(path))
  return mayComeBack(path)
    ? t("“{name}” cannot be found. It may be on a drive that is not connected.", { name })
    : t("“{name}” cannot be found. It may have been moved or deleted, so it is no longer in the recent folders.", { name })
}

/** What the first screen says when the folder MDWN had open last will not open. */
export function recentFailureMessage(cause: unknown, recentWorkspace: string | null): string {
  if (!recentWorkspace || !isUnavailableWorkspaceError(cause)) return displayErrorMessage(cause)
  const name = shortenName(pathName(recentWorkspace))
  return mayComeBack(recentWorkspace)
    ? t("“{name}”, the folder open last time, cannot be found. It may be on a drive that is not connected.", { name })
    : t("“{name}”, the folder open last time, cannot be found. It may have been moved or deleted.", { name })
}
