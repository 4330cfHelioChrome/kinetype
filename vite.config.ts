import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      // Every browser that can run the editor reads WOFF2, so the WOFF copies would only double the download.
      name: 'woff2-only',
      enforce: 'pre',
      transform(code, id) {
        if (id.includes('@fontsource') && id.endsWith('.css')) return code.replace(/,\s*url\([^)]+\.woff\)\s*format\(['"]woff['"]\)/g, '')
      },
    },
  ],
  build: { rolldownOptions: { input: ['index.html', 'download.html'] }, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
  test: { include: ['tests/**/*.test.{ts,mjs}'] },
})
