import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    /**
     * Bake the fonts into the stylesheet instead of shipping them as separate
     * files. They are the one asset the app cannot degrade gracefully without —
     * a missed font request drops the whole interface to Times — and inlining
     * makes them exactly as available as the CSS that asks for them.
     *
     * Returning undefined for everything else leaves Vite's normal 4KB rule in
     * place, so this doesn't quietly swallow other assets.
     */
    assetsInlineLimit: (filePath) => (filePath.endsWith('.woff2') ? true : undefined),
  },
})
