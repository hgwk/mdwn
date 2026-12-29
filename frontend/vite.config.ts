import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"

/* Pictures a document embeds are served by the Go side, as the asset server's
   fallback for whatever the frontend does not answer. Vite's dev server answers
   every unknown path with the page itself, so under wails dev the request never
   reached Go and every picture came back as HTML. Answered 404 here, as the
   built app's embedded assets do, so the fallback runs in both. */
const leaveWorkspaceImagesToGo: Plugin = {
  name: "mdwn-leave-workspace-images-to-go",
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      if (!request.url?.startsWith("/workspace-image/")) return next()
      response.statusCode = 404
      response.end()
    })
  },
}

/* See src/editor/languages-in-html.ts. Only for the package that nests them: a
   fenced block of JavaScript still loads the real one. */
const languagesInHtmlWhenNeeded: Plugin = {
  name: "mdwn-languages-in-html-when-needed",
  enforce: "pre",
  resolveId(source, importer) {
    if (!importer?.includes("/@codemirror/lang-html/")) return null
    return source === "@codemirror/lang-javascript" || source === "@codemirror/lang-css"
      ? path.resolve(__dirname, "./src/editor/languages-in-html.ts") : null
  },
}

export default defineConfig({
  plugins: [languagesInHtmlWhenNeeded, react(), tailwindcss(), leaveWorkspaceImagesToGo],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  test: {
    /* One file, for what jsdom is missing rather than for anything the app needs.
       See src/test-setup.ts. */
    setupFiles: ["./src/test-setup.ts"],
    /* Through the plugin above, so the tests read documents as the app does. */
    server: { deps: { inline: [/@codemirror\/lang-(markdown|html)/] } },
  },
  build: {
    /* The default warns at 500 kB, which is a download budget, and nothing here
       is downloaded - the bundle is read off disk beside the binary. So that
       warning could never be acted on, and it printed on every build until it
       was the thing you scrolled past. Something else was hiding underneath the
       output I had learned to skim, so this is set to a number that means
       something instead: a little above what the app builds today, so ordinary
       work is quiet and a jump has to explain itself.

       What is left is CodeMirror and React, all of it used. Raised from 1200
       when the editor grew link completion (@codemirror/autocomplete) and the
       index of fenced-code languages (@codemirror/language-data, whose
       grammars load on their own when a block names one): 1,120 kB to
       1,206 kB. It had grown to 1,296 kB when the languages inside HTML were
       left to load when met, above: 1,184 kB. */
    chunkSizeWarningLimit: 1300,
  },
})
