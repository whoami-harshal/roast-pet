import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// Builds the icon page on its own (not part of the app): npm run icon
export default defineConfig({
  root: resolve(__dirname),
  base: './',
  resolve: { alias: { '@shared': resolve(__dirname, '../../src/shared') } },
  build: { outDir: resolve(__dirname, '../../out/icon'), emptyOutDir: true }
})
