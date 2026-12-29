/** What the reader has asked for that can be refused, or put off by a question. */
interface Asked {
  what: string
  /** The question it can raise, by what its title says. */
  question: RegExp
  /** Whether it happened, asked once it has ended. */
  happened: () => boolean
  answer?: "save" | "discard" | "cancel"
  ended?: "done" | "not done"
  why?: string
}

/**
 * Whether what was asked for came about. Something that did not has to end all
 * the same, and say why on screen - unless the reader took it back - and an edit
 * the reader let go is no reason for it.
 */
export class MixedAsked {
  private open: Asked[] = []
  private ended: Asked[] = []

  ask(what: string, question: RegExp, asked: Promise<unknown>, happened: () => boolean = () => true) {
    // Asked twice, it is the first that does it.
    const same = this.open.find((other) => other.what === what)
    if (same) {
      same.answer = undefined
      return void asked.catch(() => {})
    }
    const it: Asked = { what, question, happened }
    this.open.push(it)
    const end = (ended: Asked["ended"], why?: string) => {
      if (!this.open.includes(it)) return
      this.open = this.open.filter((other) => other !== it)
      this.ended.push({ ...it, ended, why })
    }
    void asked.then(() => end(happened() ? "done" : "not done"), (cause: Error) => end("not done", cause.message))
  }

  /** The reader has asked for the opposite since, and either may come of it. */
  takenBack(what: string) { for (const it of this.open) if (it.what === what) it.answer = "cancel" }

  /** The answer to the question on screen, which is about the one that raised it. */
  answered(title: string, answer: Asked["answer"]) {
    const it = this.open.find(({ question }) => question.test(title))
    if (it) it.answer = answer
  }

  /** What is wrong with how things ended in this step, once it has been drawn. */
  wrong(onScreen: readonly (string | null)[]): string | null {
    const ended = this.ended.splice(0)
    for (const { what, answer, why } of ended.filter((it) => it.ended === "not done")) {
      if (answer === "discard" && why?.includes("Left unsaved")) return `${what} did not happen for an edit the reader let go: ${why}`
    }
    // Only the last to end still has the strip to itself.
    const last = ended.at(-1)
    // These are asked for in a dialog, which says itself why they were refused.
    if (last && /^renaming|to the Trash$/.test(last.what)) return null
    if (last?.ended !== "not done" || last.answer === "cancel" || onScreen.some(Boolean)) return null
    return `${last.what} did not happen and nothing says so${last.why ? ` (${last.why})` : ""}`
  }

  /** What was asked for and has neither happened nor been refused. */
  waiting() { return this.open.map(({ what }) => what) }

  /** The app has ended, and what was asked of it with it. */
  forget() {
    this.open = []
    this.ended = []
  }
}
