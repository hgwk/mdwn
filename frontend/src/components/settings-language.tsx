import { useEffect, useState } from "react"

import { ChooseLanguage, LanguageChoice } from "../../wailsjs/go/main/App"
import { SettingsChoice } from "@/components/settings-choice"
import { displayErrorMessage } from "@/lib/go-error-message"
import { t } from "@/lib/i18n"

/** The system keeps the choice, as it does the one made for an app in its own
    settings, and applies it when the app is opened. Not shown where it has no
    such place. */
export function SettingsLanguage() {
  const [choice, setChoice] = useState<string | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  useEffect(() => {
    const look = async () => {
      const { available, language } = await LanguageChoice()
      if (available) setChoice(language || "system")
    }
    look().catch(() => {})
  }, [])
  if (choice === null) return null

  const choose = (language: string) => {
    setRefusal(null)
    void ChooseLanguage(language === "system" ? "" : language).then(() => setChoice(language)).catch((cause) => setRefusal(displayErrorMessage(cause)))
  }
  return (
    <>
      <SettingsChoice
        label={t("Language")}
        hint={t("The language of the menus and of what MDWN says. A change takes effect the next time MDWN opens.")}
        value={choice}
        onChange={choose}
        options={[
          { value: "system", label: t("Follow the system") },
          // Each in its own words, for whoever cannot read the rest.
          { value: "en", label: "English" },
          { value: "ko", label: "한국어" },
          { value: "ja", label: "日本語" },
        ]}
      />
      {refusal && <p role="alert" className="text-[11px] leading-5">{refusal}</p>}
    </>
  )
}
