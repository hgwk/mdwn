import { type ReactNode, useCallback, useEffect, useRef, useState } from "react"

import {
  CommandInTerminal, CommandSetup, InstallCommand, RemoveAgentGuide, RemoveCommand, ReplaceCommand, SetUpAgentGuide,
} from "../../wailsjs/go/main/App"
import type { cli } from "../../wailsjs/go/models"
import { Button } from "@/components/ui/button"
import { displayErrorMessage } from "@/lib/go-error-message"
import { backendMessage, t, tn } from "@/lib/i18n"

const COMMAND = "/.local/bin/mdwn"

/**
 * The mdwn command and the guide for AI agents: what is on this computer, what
 * a press would make or take away, and the presses.
 *
 * Looking is all this does by itself. Nothing is written, and the shell is not
 * run, until a button is pressed.
 */
export function SettingsCommandLine() {
  const [setup, setSetup] = useState<cli.Setup | null>(null)
  const [refusal, setRefusal] = useState<{ about: "command" | "guide" | "terminal"; why: string } | null>(null)
  const [terminal, setTerminal] = useState<cli.TerminalCommand | null>(null)
  const [busy, setBusy] = useState(false)
  // A press disables its button and may take it away, and the focus with it. It
  // goes back to the button, or else to what the press changed.
  const pressed = useRef<{ button: Element; outcome: HTMLElement | null } | null>(null)
  useEffect(() => {
    if (busy || !pressed.current) return
    const { button, outcome } = pressed.current
    pressed.current = null
    if (document.activeElement === document.body) (button.isConnected ? button as HTMLElement : outcome)?.focus()
  }, [busy])

  const look = useCallback(async () => {
    try {
      setSetup(await CommandSetup())
    } catch {
      setSetup(null)
    }
  }, [])
  // Again when the window comes back: the reader may have been in a terminal.
  useEffect(() => {
    void look()
    window.addEventListener("focus", look)
    return () => window.removeEventListener("focus", look)
  }, [look])

  if (!setup) return null

  const run = async (about: "command" | "guide" | "terminal", action: () => Promise<void>) => {
    const part = document.activeElement?.closest("section[data-part]")
    pressed.current = part && document.activeElement
      ? { button: document.activeElement, outcome: part.querySelector<HTMLElement>("[data-outcome]") } : null
    setBusy(true)
    setRefusal(null)
    try {
      await action()
    } catch (cause) {
      setRefusal({ about, why: displayErrorMessage(cause) })
      await look()
    } finally {
      setBusy(false)
    }
  }
  const change = (about: "command" | "guide", action: () => Promise<cli.Setup>) => run(about, async () => {
    setTerminal(null)
    setSetup(await action())
  })

  const { command, guide } = setup
  const home = command.path.endsWith(COMMAND) ? command.path.slice(0, -COMMAND.length) : ""
  const short = (path: string) => home && path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path
  const here = guide.some((place) => place.state.startsWith("installed"))
  const complete = guide.every((place) => place.state !== "missing" && !place.state.startsWith("installed, "))
  const refused = (about: string) => refusal?.about === about && <p role="alert" className="text-foreground">{refusal.why}</p>

  return (
    <>
      <Part label={t("Terminal command")}>
        <p>
          {tn("{command} opens documents here from a terminal, and lets AI agents show you one and see what you have selected. It is a link to this app. Nothing is written until you press a button.", { command: <Code>mdwn</Code> })}
        </p>
        <div data-outcome tabIndex={-1} className="outline-none">
          <Where name={t("Link")} path={short(command.path)} state={commandState(setup, short)} />
        </div>
        {setup.warning && <p>{backendMessage(setup.warning)}</p>}
        {refused("command")}
        <div className="flex flex-wrap gap-2">
          {command.state === "missing" && <Action label={t("Install command")} busy={busy} onPress={() => change("command", InstallCommand)}>{t("Install")}</Action>}
          {command.state === "leads to an app that is gone" && <Action label={t("Replace command")} busy={busy} onPress={() => change("command", ReplaceCommand)}>{t("Replace")}</Action>}
          {command.state === "installed" && <Action label={t("Remove command")} busy={busy} onPress={() => change("command", RemoveCommand)}>{t("Remove")}</Action>}
          <Action label={t("Check in a terminal")} busy={busy} onPress={() => run("terminal", async () => setTerminal(await CommandInTerminal()))}>{t("Check in a terminal")}</Action>
        </div>
        <p role="status">{terminal ? inTerminal(terminal, command, short) : t("The check runs your shell and its startup files, to see where it looks for commands.")}</p>
        {refused("terminal")}
      </Part>

      <Part label={t("Guide for AI agents")}>
        <p>
          {tn("A short file that tells Claude Code and other agents on this computer when to use {command}, and a link to it for each agent that keeps its own folder. The same as {setup}.", { command: <Code>mdwn</Code>, setup: <Code>mdwn skill setup</Code> })}
        </p>
        <ul data-outcome tabIndex={-1} aria-label={t("Files of the guide")} className="grid gap-2 outline-none">
          {guide.map((place) => <li key={place.path}><Where name={t(place.name)} path={short(place.path)} state={guideState[place.state] ?? place.state} /></li>)}
        </ul>
        {refused("guide")}
        <div className="flex flex-wrap gap-2">
          {!complete && <Action label={here ? t("Update guide") : t("Add guide")} busy={busy} onPress={() => change("guide", SetUpAgentGuide)}>{here ? t("Update") : t("Add")}</Action>}
          {here && <Action label={t("Remove guide")} busy={busy} onPress={() => change("guide", RemoveAgentGuide)}>{t("Remove")}</Action>}
        </div>
      </Part>
    </>
  )
}

/** What is there, and what a press would do about it. */
const guideState: Record<string, string> = {
  missing: t("Not there. Adding writes it."),
  installed: t("There."),
  "installed, from another version": t("There, from another version. Updating rewrites it."),
  "not used here": t("This agent is not used here, so nothing is written."),
  "not ours": t("Not written by MDWN, so it is left alone."),
}

function commandState({ command, binary, leadsTo }: cli.Setup, short: (path: string) => string) {
  if (command.state === "missing") return t("Not there. Installing links it to {app}.", { app: short(binary) })
  if (command.state === "installed") return t("Leads to this app.")
  if (command.state === "leads to an app that is gone") return t("Leads to {old}, where MDWN no longer is. Replacing links it to {app}.", { old: short(leadsTo), app: short(binary) })
  return leadsTo
    ? t("Leads to {old}, not to this app, so it is left alone. Delete it yourself to install this one.", { old: short(leadsTo) })
    : t("A file MDWN did not make is there, so it is left alone.")
}

function inTerminal({ onPath, runs }: cli.TerminalCommand, command: cli.Place, short: (path: string) => string) {
  if (runs && runs !== command.path) return t("A new terminal runs {path} instead.", { path: short(runs) })
  if (runs) return t("A new terminal finds it.")
  if (onPath) return t("A new terminal looks in ~/.local/bin.")
  return t("A new terminal does not look in ~/.local/bin. Add this line to your shell's startup file: export PATH=\"$HOME/.local/bin:$PATH\"")
}

function Part({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section data-part aria-label={label} className="grid min-w-0 gap-2 [overflow-wrap:anywhere] text-[11px] leading-5 text-muted-foreground">
      <h3 className="text-xs font-medium text-sidebar-foreground">{label}</h3>
      {children}
    </section>
  )
}

function Where({ name, path, state }: { name: string; path: string; state: string }) {
  return (
    <p className="min-w-0 [overflow-wrap:anywhere]">
      <span className="text-foreground">{name}</span> <Code>{path}</Code>
      <span className="block">{state}</span>
    </p>
  )
}

const Code = ({ children }: { children: ReactNode }) => <code className="font-mono text-[10px] break-all text-foreground">{children}</code>

function Action({ label, busy, onPress, children }: { label: string; busy: boolean; onPress: () => void; children: ReactNode }) {
  return <Button type="button" variant="outline" size="xs" aria-label={label} disabled={busy} onClick={onPress}>{children}</Button>
}
