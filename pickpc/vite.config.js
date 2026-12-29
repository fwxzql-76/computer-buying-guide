import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'
import vue from '@vitejs/plugin-vue'
import { createDemoSnapshot } from './radar.mjs'

export default defineConfig({
  plugins: [
    vue(),
    {
      name: 'offline-market',
      generateBundle() {
        const file = new URL('./data/quotes.json', import.meta.url)
        const { date } = JSON.parse(readFileSync(file, 'utf8'))
        this.emitFile({
          type: 'asset',
          fileName: 'radar-demo.json',
          source: JSON.stringify(createDemoSnapshot(date)),
        })
      },
    },
  ],
  build: { chunkSizeWarningLimit: 650 },
})
