import { FolderOpen } from "lucide-react"

import { Button } from "@/components/ui/button"
import { isMac } from "@/lib/platform"

interface EmptyWorkspaceProps {
  busy: boolean
  error: string | null
  onOpen: () => Promise<void>
}

const openShortcut = isMac ? "⌘O" : "Ctrl+O"

export function EmptyWorkspace({ busy, error, onOpen }: EmptyWorkspaceProps) {
  return (
    <main className="grid h-full place-items-center bg-background text-foreground">
      <section className="w-full max-w-md px-10">
        <div className="border-s-2 border-spine ps-5">
          <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
            Local-first Markdown
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.02em]">MDWN</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Open a folder to edit the Markdown documents inside it. The text on disk stays the only copy.
          </p>
        </div>
        <div className="mt-7 flex items-center gap-3 ps-5">
          <Button onClick={() => void onOpen()} disabled={busy}>
            <FolderOpen />
            {busy ? "Opening…" : "Open folder"}
          </Button>
          <span className="text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
            {openShortcut}
          </span>
        </div>
        {error && (
          <p className="mt-5 flex items-start gap-2 ps-5 text-xs leading-5 text-destructive">
            <span aria-hidden className="mt-1.5 size-1.5 shrink-0 bg-destructive" />
            <span>{error}</span>
          </p>
        )}
      </section>
    </main>
  )
}
