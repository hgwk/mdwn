// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

const go = { ChooseLanguage: vi.fn(), LanguageChoice: vi.fn() }
vi.mock("../../wailsjs/go/main/App", () => ({
  ChooseLanguage: (language: string) => go.ChooseLanguage(language), LanguageChoice: () => go.LanguageChoice(),
}))

import { SettingsLanguage } from "@/components/settings-language"

beforeEach(() => {
  go.ChooseLanguage.mockReset().mockResolvedValue(undefined)
  go.LanguageChoice.mockResolvedValue({ available: true, language: "" })
})
afterEach(cleanup)

const checked = () => screen.getAllByRole("radio").find((each) => each.getAttribute("aria-checked") === "true")?.textContent

it("follows the system until one is chosen, and goes back to it", async () => {
  render(<SettingsLanguage />)
  await waitFor(() => expect(checked()).toBe("Follow the system"))
  fireEvent.click(screen.getByRole("radio", { name: "한국어" }))
  await waitFor(() => expect(checked()).toBe("한국어"))
  expect(go.ChooseLanguage).toHaveBeenLastCalledWith("ko")
  fireEvent.click(screen.getByRole("radio", { name: "Follow the system" }))
  await waitFor(() => expect(go.ChooseLanguage).toHaveBeenLastCalledWith(""))
})

it("says so when it could not be kept, and shows what still holds", async () => {
  go.LanguageChoice.mockResolvedValue({ available: true, language: "ja" })
  go.ChooseLanguage.mockRejectedValue("MDWN does not have that language")
  render(<SettingsLanguage />)
  await waitFor(() => expect(checked()).toBe("日本語"))
  fireEvent.click(screen.getByRole("radio", { name: "English" }))
  expect((await screen.findByRole("alert")).textContent).toBe("MDWN does not have that language")
  expect(checked()).toBe("日本語")
})

it("is not there where the system keeps no such choice", async () => {
  go.LanguageChoice.mockResolvedValue({ available: false, language: "" })
  const { container } = render(<SettingsLanguage />)
  await Promise.resolve()
  expect(container.innerHTML).toBe("")
})
