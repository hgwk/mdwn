import { useCallback, useEffect, useRef } from "react"

import { EventsOn } from "../../wailsjs/runtime/runtime"
import { aModalIsOpen, type ModalSources } from "@/lib/modal-state"
import { isMac } from "@/lib/platform"
import { commandForKey } from "@/lib/shortcuts"
import { stepZoom } from "@/lib/zoom"

export interface AppCommandHandlers {
  resolvingUnsaved: boolean
  modals: ModalSources
  onNewDocument: () => void
  onNewFolder: () => void
  onOpenFolder: () => void
  onQuickOpen: () => void
  onSearch: () => void
  onGoToHeading: () => void
  onCommandPalette: () => void
  onSave: () => void
  onDuplicate: () => void
  onCloseTab: () => void
  onNextTab: () => void
  onPreviousTab: () => void
  onBack: () => void
  onForward: () => void
  onToggleSidebar: () => void
  onOpenSettings: () => void
}

/**
 * The window's commands, from the native menu and from the keyboard.
 *
 * Every chord in lib/shortcuts.json is also an accelerator on the native menu
 * (menu.go), which reaches this through the mdwn:command event. That is not a
 * double-fire: NSApplication offers a key-down to the main menu first, and only
 * forwards it down the responder chain when no item claims it, so the webview
 * never sees Cmd+S while the menu owns it.
 *
 * This said six of them, and that toggle sidebar and toggle source had no menu
 * item so arrived only through the listener below. Both have been under View for
 * a while. A stale comment here is worse than none: it is the reasoning someone
 * uses to decide whether the listener is dead code, and it pointed at two
 * commands that would have seemed to depend on it. The manifest test now holds
 * the app to having a menu item for every one of them.
 *
 * So the listener is the path used when no menu owns the key - another platform,
 * or a menu that failed to build. Kept for that reason rather than deleted,
 * because neither the fallback nor its removal can be observed from the running
 * app: the native window takes no scripted keys without accessibility
 * permission, and the browser tab wails dev serves has no menu at all.
 */
export function useAppCommands(handlers: AppCommandHandlers) {
  const available = commandIsAvailable(handlers)

  useEffect(() => {
    const run = (command: string) => {
      if (!commandIsAvailable(handlers)) return
      const act = commands(handlers)[command]
      act?.()
    }
    const unsubscribe = EventsOn("mdwn:command", run)
    const listener = (event: KeyboardEvent) => {
      const command = commandForKey(event, isMac)
      if (!command) return
      event.preventDefault()
      run(command)
    }
    window.addEventListener("keydown", listener)
    return () => {
      unsubscribe()
      window.removeEventListener("keydown", listener)
    }
  })

  // Reported back so the guide a held modifier raises can say the same thing the
  // guard does. It listed nine shortcuts while a dialog was open and every one of
  // them would have been refused - and the reader most likely holding the key
  // there is reaching for Cmd+W to dismiss the dialog, which is the case the
  // guard exists for.
  /** Runs a command by name, as the command palette chooses one - after its
      dialog has closed, so it reads the handlers as they are then, not as they
      were when the palette opened and a dialog was up. */
  const latest = useRef(handlers)
  latest.current = handlers
  const run = useCallback((command: string) => {
    if (!commandIsAvailable(latest.current)) return
    commands(latest.current)[command]?.()
  }, [])
  return { available, run }
}

/**
 * A sheet owns the key window's commands. Without this, Cmd+W closed the
 * document behind an open dialog - the dialog stayed and the tab went, and Cmd+W
 * is what a Mac reader presses to dismiss a dialog. Asked here rather than in the
 * key listener so the native menu's accelerators stand down with it.
 */
export function commandIsAvailable(handlers: AppCommandHandlers): boolean {
  return !handlers.resolvingUnsaved && !aModalIsOpen(handlers.modals)
}

export function commands(handlers: AppCommandHandlers): Record<string, () => void> {
  return {
    "new-document": handlers.onNewDocument,
    "new-folder": handlers.onNewFolder,
    "open-folder": handlers.onOpenFolder,
    "quick-open": handlers.onQuickOpen,
    "search-workspace": handlers.onSearch,
    "go-to-heading": handlers.onGoToHeading,
    "command-palette": handlers.onCommandPalette,
    save: handlers.onSave,
    "duplicate-document": handlers.onDuplicate,
    "close-tab": handlers.onCloseTab,
    "next-tab": handlers.onNextTab,
    "previous-tab": handlers.onPreviousTab,
    "go-back": handlers.onBack,
    "go-forward": handlers.onForward,
    // The window's own size, which nothing else in the app holds state for.
    "zoom-in": () => stepZoom(1),
    "zoom-out": () => stepZoom(-1),
    "zoom-reset": () => stepZoom(0),
    "toggle-sidebar": handlers.onToggleSidebar,
    "open-settings": handlers.onOpenSettings,
  }
}
