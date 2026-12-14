import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'

const shared = { '@shared': resolve(__dirname, 'src/shared') }

export default defineConfig({
  main: {
    resolve: { alias: shared }
  },
  preload: {
    resolve: { alias: shared }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    resolve: { alias: shared },
    build: {
      rollupOptions: {
        input: {
          pet: resolve(__dirname, 'src/renderer/pet/index.html'),
          settings: resolve(__dirname, 'src/renderer/settings/index.html'),
          report: resolve(__dirname, 'src/renderer/report/index.html'),
          onboarding: resolve(__dirname, 'src/renderer/onboarding/index.html')
        }
      }
    }
  }
})
