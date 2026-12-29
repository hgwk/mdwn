const initials = [..."ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"]
const vowels = ["ㅏ", "ㅐ", "ㅑ", "ㅒ", "ㅓ", "ㅔ", "ㅕ", "ㅖ", "ㅗ", "ㅗㅏ", "ㅗㅐ", "ㅗㅣ", "ㅛ", "ㅜ", "ㅜㅓ", "ㅜㅔ", "ㅜㅣ", "ㅠ", "ㅡ", "ㅡㅣ", "ㅣ"]
const finals = ["", "ㄱ", "ㄲ", "ㄱㅅ", "ㄴ", "ㄴㅈ", "ㄴㅎ", "ㄷ", "ㄹ", "ㄹㄱ", "ㄹㅁ", "ㄹㅂ", "ㄹㅅ", "ㄹㅌ", "ㄹㅍ", "ㄹㅎ", "ㅁ", "ㅂ", "ㅂㅅ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"]
const firstSyllable = 0xac00
const syllables = initials.length * vowels.length * finals.length

/** The text with each Hangul syllable as the letters pressed to type it: 회의 is
    ㅎㅗㅣㅇㅡㅣ. A name being typed is always the start of the name in this
    form, though not as syllables: 회 becomes 횡 on its way to 회의. */
export function hangulKeys(text: string): string {
  let keys = ""
  for (const character of text.normalize("NFC")) {
    const at = character.charCodeAt(0) - firstSyllable
    if (at < 0 || at >= syllables) {
      keys += character
      continue
    }
    const vowel = Math.floor(at / finals.length)
    keys += initials[Math.floor(vowel / vowels.length)] + vowels[vowel % vowels.length] + finals[at % finals.length]
  }
  return keys
}

/** Whether a character is a Hangul syllable, or a letter not yet in one. */
export function isHangul(character: string): boolean {
  return /[\u3131-\u3163\uac00-\ud7a3]/.test(character)
}
