import { ParseContext } from "@codemirror/language"
import { languages } from "@codemirror/language-data"
import { Parser, type Input, type PartialParse, type TreeFragment } from "@lezer/common"

type Configuration = Parameters<LoadedParser["configure"]>[0]
type LoadedParser = Parser & { configure(configuration: { top?: string }): LoadedParser }

/** Those still on their way. */
const arriving = new Set<Promise<void>>()

/** When every language met so far can be read, for a page that is drawn once. */
export const languagesInHtmlRead = () => Promise.allSettled(arriving)

/**
 * JavaScript and CSS as they stand inside HTML: a `<script>`, a `<style>`, a
 * `style` attribute. @codemirror/lang-html, which the Markdown language brings
 * with it, asks for both at once, and they were a tenth of what the app reads
 * before it draws its window. vite.config.ts gives it these in their place: each
 * loads the first time a document holds some, as a fenced block's language does,
 * and what was passed over is read again then.
 */
class ParserWhenNeeded extends Parser {
  private loaded: LoadedParser | null = null
  private loading: Promise<void> | null = null

  constructor(private readonly name: string, private readonly configuration?: Configuration) { super() }

  configure(configuration: Configuration) { return new ParserWhenNeeded(this.name, configuration) }

  createParse(input: Input, fragments: readonly TreeFragment[], ranges: readonly { from: number, to: number }[]): PartialParse {
    if (this.loaded) return this.loaded.createParse(input, fragments, ranges)
    this.loading ??= this.load()
    return ParseContext.getSkippingParser(this.loading).createParse(input, fragments, ranges)
  }

  private load() {
    const loading = languages.find((each) => each.name === this.name)!.load().then(({ language }) => {
      const parser = language.parser as LoadedParser
      this.loaded = this.configuration ? parser.configure(this.configuration) : parser
    }).finally(() => arriving.delete(loading))
    arriving.add(loading)
    return loading
  }
}

const whenNeeded = (name: string) => ({ parser: new ParserWhenNeeded(name) })
/** What typing in them would be helped by; the editor completes only links. */
const nothingMore = () => ({ support: [] })

export const javascriptLanguage = whenNeeded("JavaScript")
export const typescriptLanguage = whenNeeded("TypeScript")
export const jsxLanguage = whenNeeded("JSX")
export const tsxLanguage = whenNeeded("TSX")
export const cssLanguage = whenNeeded("CSS")
export const javascript = nothingMore
export const css = nothingMore
