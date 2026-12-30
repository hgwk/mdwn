// @vitest-environment jsdom
import { render } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"

import { displayErrorMessage } from "@/lib/go-error-message"
import { backendMessage, speak, t, tn } from "@/lib/i18n"

afterEach(() => speak("en"))

it("says the English it is given until another language is chosen, and again after", async () => {
  expect(t("Close {name}", { name: "a.md" })).toBe("Close a.md")
  await speak("ko")
  expect(t("Close {name}", { name: "a.md" })).toBe("a.md 닫기")
  expect(document.documentElement.lang).toBe("ko")
  await speak("ja")
  expect(t("Save")).toBe("保存")
  await speak("fr")
  expect(t("Save")).toBe("Save")
})

it("leaves a text it has no words for, and a name that looks like a place for one", async () => {
  await speak("ko")
  expect(t("Not in the list")).toBe("Not in the list")
  expect(t("constructor")).toBe("constructor")
  expect(t("Close {name}", { name: "{name} $& $1" })).toBe("{name} $& $1 닫기")
})

it("puts elements where the language has them", async () => {
  await speak("ko")
  const { container } = render(<p>{tn("Sent with the mdwn command by “{name}”:", { name: <b>claude</b> })}</p>)
  expect(container.innerHTML).toBe("<p>“<b>claude</b>”이(가) mdwn 명령으로 보냄:</p>")
})

it("says what the Go side says, and the cause inside it", async () => {
  const refused = 'Error: "he said \\"hi\\".md" cannot be written here: permission denied'
  expect(displayErrorMessage(refused)).toBe('"he said "hi".md" cannot be written here: permission denied')
  await speak("ko")
  expect(displayErrorMessage(refused)).toBe('"he said "hi".md": 여기에 쓸 수 없습니다: 권한이 없습니다')
  expect(backendMessage('"a.md" is open in another program: "Word"')).toBe('"a.md": 다른 프로그램 "Word"이(가) 열고 있습니다')
  expect(backendMessage('"a.md" is no longer in this workspace')).toBe('"a.md": 작업 폴더에 없습니다')
  expect(backendMessage("something new")).toBe("something new")
  expect(displayErrorMessage('workspace folder is unavailable: "notes"')).toContain('"notes" 폴더를 찾을 수 없습니다')
})
