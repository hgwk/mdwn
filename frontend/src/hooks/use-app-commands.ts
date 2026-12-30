import { useCallback, useEffect, useRef } from "react"

import { SetAvailableCommands } from "../../wailsjs/go/main/App"
import { BrowserOpenURL, EventsOn } from "../../wailsjs/runtime/runtime"
import { useCaretInTheText } from "@/hooks/use-caret-in-the-text"
import { formattingCommands } from "@/editor/formatting"
import { caretEditor } from "@/lib/front-editor"
import { aModalIsOpen, type ModalSources } from "@/lib/modal-state"
import { isMac } from "@/lib/platform"
import { commandForKey, formatShortcuts, shortcuts } from "@/lib/shortcuts"
import { clearChangedDocuments } from "@/lib/changed-documents"
import { stepZoom } from "@/lib/zoom"

export interface AppCommandHandlers {
  resolvingUnsaved: boolean
  /** False on the first screen, which has no document, tree or panel to act on. */
  workspaceOpen: boolean
  openTabs: number
  documentOpen: boolean
  /** Places in the document on screen marked as changed outside. */
  outsideChangeCount: number
  modals: ModalSources
  /** Commands with nothing to act on now, such as Back on the first document.
      Dimmed in the menus and not refused: running one does nothing, and what
      this says can be a moment behind two quick presses. */
  nothingFor?: readonly string[]
  onNewDocument: () => void
  onNewFolder: () => void
  onOpenFolder: () => void
  onOpenRecent: () => void
  onQuickOpen: () => void
  onSearch: () => void
  onGoToHeading: () => void
  onFind: () => void
  onCommandPalette: () => void
  onSave: () => void
  onDuplicate: () => void
  onPastVersions: () => void
  onCopyReference: () => void
  onSendReference: () => void
  onPrint: () => void
  onNextChange: () => void
  onPreviousChange: () => void
  onPutBackChange: () => void
  onKeepChange: () => void
  onCompareChanges: () => void
  onClearChanges: () => void
  onCloseTab: () => void
  onReopenTab: () => void
  onNextTab: () => void
  onPreviousTab: () => void
  onBack: () => void
  onForward: () => void
  onNextChangedDocument: () => void
  onToggleSidebar: () => void
  onToggleOutline: () => void
  onOpenSettings: () => void
}

/**
 * The window's commands, from the native menu and from the keyboard.
 *
 * Every chord in lib/shortcuts.json is also an accelerator on the native menu
 * (menu.go), which reaches this through the mdwn:command event. That is not a
 * double-fire: a key the menu takes never reaches the page, and one the page is
 * given first goes on to the menu only when the page did not prevent it
 * (WebKit's WebViewImpl::performKeyEquivalent and doneWithKeyEvent). The
 * listener below prevents what it answers, and so does the editor's keymap.
 *
 * The Format menu's keys are that keymap's and not the listener's. Pressed in
 * another field they do nothing to the document: the menu is dimmed there, and
 * runFormat asks again where the caret is.
 *
 * This said six of them, and that toggle sidebar and toggle source had no menu
 * item so arrived only through the listener below. Both have been under View for
 * a while. A stale comment here is worse than none: it is the reasoning someone
 * uses to decide whether the listener is dead code, and it pointed at two
 * commands that would have seemed to depend on it. The manifest test now holds
 * the app to having a menu item for every one of them.
 *
 * The listener is also the only path on another platform, or with a menu that
 * failed to build. Neither that nor the menu's can be observed from the running
 * app: the native window takes no scripted keys without accessibility
 * permission, and the browser tab wails dev serves has no menu at all.
 */
export function useAppCommands(handlers: AppCommandHandlers) {
  const available = commandIsAvailable(handlers)
  const caretInTheText = useCaretInTheText()

  useEffect(() => {
    const run = (command: string) => {
      if (formatShortcuts.some((entry) => entry.command === command)) return available ? runFormat(command) : undefined
      if (commandCanRun(handlers, command)) commands(handlers)[command]?.()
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

  // The menus dim what is not on this list.
  const runnable = [
    ...shortcuts.filter((entry) => commandCanRun(handlers, entry.command) && !handlers.nothingFor?.includes(entry.command)),
    ...(available && handlers.documentOpen && caretInTheText ? formatShortcuts : []),
  ].map((entry) => entry.command).join(" ")
  useEffect(() => { void SetAvailableCommands(runnable ? runnable.split(" ") : []) }, [runnable])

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
    if (commandCanRun(latest.current, command)) commands(latest.current)[command]?.()
  }, [])
  /** Whether choosing it in the palette, whose own dialog is up, would do anything. */
  const listed = useCallback((command: string) =>
    hasSubject(latest.current, command) && !latest.current.nothingFor?.includes(command), [])
  return { available, run, listed }
}

/** From the menu, on the text the caret is in and nowhere else. */
function runFormat(command: string) {
  const view = caretEditor()
  if (view) formattingCommands.find((entry) => entry.command === command)?.run(view)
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

const withoutAFolder = new Set(["open-folder", "open-recent", "open-settings", "new-version", "zoom-in", "zoom-out", "zoom-reset"])
const needsADocument = new Set(["save", "duplicate-document", "past-versions", "close-tab", "find", "go-to-heading", "toggle-outline", "copy-reference", "send-reference", "print"])
const needsAnotherTab = new Set(["next-tab", "previous-tab"])
const needsOutsideChanges = new Set(["next-change", "previous-change", "put-back-change", "keep-change", "compare-changes", "clear-changes"])

/** Whether the command has something to act on, whatever dialog is up. On the
    first screen Cmd+P raised a switcher that nothing drew, and with it
    "up" every later command stood down, Cmd+O included. */
function hasSubject(handlers: AppCommandHandlers, command: string): boolean {
  return (handlers.workspaceOpen || withoutAFolder.has(command))
    && (handlers.documentOpen || !needsADocument.has(command))
    && (handlers.openTabs > 1 || !needsAnotherTab.has(command))
    && (handlers.outsideChangeCount > 0 || !needsOutsideChanges.has(command))
}

function commandCanRun(handlers: AppCommandHandlers, command: string): boolean {
  return commandIsAvailable(handlers) && hasSubject(handlers, command)
}

export function commands(handlers: AppCommandHandlers): Record<string, () => void> {
  return {
    "new-document": handlers.onNewDocument,
    "new-folder": handlers.onNewFolder,
    "open-folder": handlers.onOpenFolder,
    "open-recent": handlers.onOpenRecent,
    "quick-open": handlers.onQuickOpen,
    "search-workspace": handlers.onSearch,
    "go-to-heading": handlers.onGoToHeading,
    find: handlers.onFind,
    "command-palette": handlers.onCommandPalette,
    save: handlers.onSave,
    "duplicate-document": handlers.onDuplicate,
    "past-versions": handlers.onPastVersions,
    "copy-reference": handlers.onCopyReference,
    "send-reference": handlers.onSendReference,
    print: handlers.onPrint,
    "close-tab": handlers.onCloseTab,
    "reopen-closed-tab": handlers.onReopenTab,
    "next-tab": handlers.onNextTab,
    "previous-tab": handlers.onPreviousTab,
    "go-back": handlers.onBack,
    "go-forward": handlers.onForward,
    "next-change": handlers.onNextChange,
    "previous-change": handlers.onPreviousChange,
    "put-back-change": handlers.onPutBackChange,
    "keep-change": handlers.onKeepChange,
    "compare-changes": handlers.onCompareChanges,
    "clear-changes": handlers.onClearChanges,
    "next-changed-document": handlers.onNextChangedDocument,
    // The marks are kept in one place of their own, which clears them.
    "see-changed-documents": clearChangedDocuments,
    // The window's own size, which nothing else in the app holds state for.
    "zoom-in": () => stepZoom(1),
    "zoom-out": () => stepZoom(-1),
    "zoom-reset": () => stepZoom(0),
    "toggle-sidebar": handlers.onToggleSidebar,
    "toggle-outline": handlers.onToggleOutline,
    "open-settings": handlers.onOpenSettings,
    // In the browser: MDWN itself never goes to the network.
    "new-version": () => BrowserOpenURL("https://github.com/hgwk/mdwn/releases/latest"),
  }
}
