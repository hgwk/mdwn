import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  test: {
    /* One file, for what jsdom is missing rather than for anything the app needs.
       See src/test-setup.ts. */
    setupFiles: ["./src/test-setup.ts"],
  },
  build: {
    /* The default warns at 500 kB, which is a download budget, and nothing here
       is downloaded - the bundle is read off disk beside the binary. So that
       warning could never be acted on, and it printed on every build until it
       was the thing you scrolled past. Something else was hiding underneath the
       output I had learned to skim, so this is set to a number that means
       something instead: a little above what the app builds today, so ordinary
       work is quiet and a jump has to explain itself.

       Checked before choosing it: mermaid, katex and shiki are named in the
       renderer's imports but tree-shaken out, so what is left is CodeMirror,
       React and the Markdown pipeline, all of it used. */
    chunkSizeWarningLimit: 1700,
  },
})
