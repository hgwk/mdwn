import { shortenName } from "@/lib/display-name"
import { readGoQuotedName } from "@/lib/go-quoted-name"
import { t } from "@/lib/i18n"

const gone = (name: string) => t("{name} cannot be found. It may have been moved or deleted, or be on a drive that is not connected.", { name })

const plainly: Record<string, (name: string) => string> = {
  "workspace folder is unavailable": gone,
  "workspace folder is missing": gone,
  "workspace folder was replaced": (name) => t("{name} is no longer the folder that was opened: another has taken its place. Open it again to go on.", { name }),
  "workspace changed before it could be opened": (name) => t("{name} changed before it could be opened. Open it again.", { name }),
}

/**
 * What is wrong with a folder and what to do about it, for a message whose words
 * the classifiers read (document-save-issue, recent-workspace-message) and a
 * reader should not have to. Null for any other message.
 */
export function folderProblem(message: string): string | null {
  for (const [contract, say] of Object.entries(plainly)) {
    if (!message.startsWith(`${contract}: `)) continue
    const rest = message.slice(contract.length + 2)
    const quoted = readGoQuotedName(rest)
    if (!quoted) return null
    const name = `"${shortenName(quoted.name)}"`
    const cause = rest.slice(quoted.end).trim()
    if (cause === "is not a folder") return t("{name} is not a folder.", { name })
    if (cause === ": permission denied") {
      return t("MDWN is not allowed to read {name}. Check its permissions in Finder, or allow MDWN in System Settings > Privacy & Security > Files and Folders.", { name })
    }
    return cause ? null : say(name)
  }
  return null
}
