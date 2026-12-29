// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

const go = vi.hoisted(() => ({
  CommandInTerminal: vi.fn(), CommandSetup: vi.fn(), InstallCommand: vi.fn(),
  RemoveAgentGuide: vi.fn(), RemoveCommand: vi.fn(), ReplaceCommand: vi.fn(), SetUpAgentGuide: vi.fn(),
}))
vi.mock("../../wailsjs/go/main/App", () => go)
import { SettingsCommandLine } from "@/components/settings-command-line"

const app = "/Applications/MDWN.app/Contents/MacOS/MDWN"
function setup(command = "missing", guide = ["missing", "missing", "not used here"], rest = {}) {
  const names = [["Skill", ".agents/skills/mdwn/SKILL.md"], ["Claude Code", ".claude/skills/mdwn"], ["Gemini / Antigravity", ".gemini/skills/mdwn"]]
  return {
    command: { name: "mdwn", path: "/h/.local/bin/mdwn", state: command }, binary: app, leadsTo: "", warning: "",
    guide: names.map(([name, path], index) => ({ name, path: `/h/${path}`, state: guide[index] })), ...rest,
  }
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
const said = () => document.body.textContent

beforeEach(() => { vi.resetAllMocks(); go.CommandSetup.mockResolvedValue(setup()) })
afterEach(cleanup)

it("only looks until something is pressed, and says first what a press would write", async () => {
  render(<SettingsCommandLine />)
  await screen.findByText("Terminal command")
  expect(said()).toContain("~/.local/bin/mdwn")
  expect(said()).toContain(`Installing links it to ${app}`)
  expect(said()).toContain("~/.agents/skills/mdwn/SKILL.md")
  expect(said()).toContain("~/.claude/skills/mdwn")
  expect(said()).toContain("This agent is not used here, so nothing is written.")
  for (const [name, call] of Object.entries(go)) if (name !== "CommandSetup") expect(call, name).not.toHaveBeenCalled()
})

it("installs and removes the command, and the guide", async () => {
  go.InstallCommand.mockResolvedValue(setup("installed"))
  go.SetUpAgentGuide.mockResolvedValue(setup("installed", ["installed", "installed", "not used here"]))
  go.RemoveAgentGuide.mockResolvedValue(setup("installed"))
  go.RemoveCommand.mockResolvedValue(setup())
  render(<SettingsCommandLine />)
  await screen.findByRole("button", { name: "Install command" })
  press("Install command")
  await screen.findByRole("button", { name: "Remove command" })
  expect(said()).toContain("Leads to this app.")
  press("Add guide")
  await screen.findByRole("button", { name: "Remove guide" })
  expect(screen.queryByRole("button", { name: /Add guide|Update guide/ })).toBeNull()
  press("Remove guide")
  await screen.findByRole("button", { name: "Add guide" })
  press("Remove command")
  await screen.findByRole("button", { name: "Install command" })
})

it("offers nothing over what another program put there, and says what it is", async () => {
  go.CommandSetup.mockResolvedValue(setup("not ours", undefined, { leadsTo: "/other/mdwn", warning: "MDWN is not in the Applications folder." }))
  render(<SettingsCommandLine />)
  await screen.findByText(/Leads to \/other\/mdwn, not to this app/)
  expect(screen.queryByRole("button", { name: /Install command|Remove command/ })).toBeNull()
  expect(said()).toContain("MDWN is not in the Applications folder.")
})

it("replaces the link of an app that was moved, once it is pressed", async () => {
  go.CommandSetup.mockResolvedValue(setup("leads to an app that is gone", undefined, { leadsTo: "/old/MDWN.app/Contents/MacOS/MDWN" }))
  go.ReplaceCommand.mockResolvedValue(setup("installed"))
  render(<SettingsCommandLine />)
  await screen.findByText(/Leads to \/old\/MDWN.app\/Contents\/MacOS\/MDWN, where MDWN no longer is/)
  expect(screen.queryByRole("button", { name: /Install command|Remove command/ })).toBeNull()
  press("Replace command")
  await screen.findByRole("button", { name: "Remove command" })
  expect(go.InstallCommand).not.toHaveBeenCalled()
})

/** jsdom keeps the focus on a button it disables; WebKit does not. */
it("leaves the focus on what a press changed when its button goes", async () => {
  go.InstallCommand.mockResolvedValue(setup("installed"))
  render(<SettingsCommandLine />)
  const install = await screen.findByRole("button", { name: "Install command" })
  install.focus()
  fireEvent.click(install)
  await screen.findByRole("button", { name: "Remove command" })
  await vi.waitFor(() => expect(document.activeElement?.textContent).toContain("Leads to this app."))
})

it("offers to update a guide from another version", async () => {
  go.CommandSetup.mockResolvedValue(setup("installed", ["installed, from another version", "installed", "not used here"]))
  render(<SettingsCommandLine />)
  expect(await screen.findByRole("button", { name: "Update guide" })).toBeTruthy()
})

it("says why something was refused, and looks again", async () => {
  go.InstallCommand.mockRejectedValue("/h/.local/bin/mdwn is a file of its own, so it was left as it is")
  render(<SettingsCommandLine />)
  await screen.findByRole("button", { name: "Install command" })
  press("Install command")
  expect((await screen.findByRole("alert")).textContent).toContain("left as it is")
  expect(go.CommandSetup).toHaveBeenCalledTimes(2)
})

it.each([
  [{ onPath: true, runs: "/h/.local/bin/mdwn" }, "A new terminal finds it."],
  [{ onPath: true, runs: "/other/mdwn" }, "A new terminal runs /other/mdwn instead."],
  [{ onPath: true, runs: "" }, "A new terminal looks in ~/.local/bin."],
  [{ onPath: false, runs: "" }, "does not look in ~/.local/bin. Add this line"],
])("runs the shell only when asked, and says what a terminal does: %j", async (answer, sentence) => {
  go.CommandInTerminal.mockResolvedValue(answer)
  render(<SettingsCommandLine />)
  await screen.findByRole("button", { name: "Check in a terminal" })
  expect(go.CommandInTerminal).not.toHaveBeenCalled()
  press("Check in a terminal")
  await vi.waitFor(() => expect(screen.getByRole("status").textContent).toContain(sentence))
})
