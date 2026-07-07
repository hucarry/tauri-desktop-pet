import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  clearScreen: false,
  server: {
    host: '0.0.0.0',
    port: 30140,
    strictPort: true,
    hmr: { protocol: 'ws', host: 'localhost', port: 30141 },
    watch: {
      // Rust 端的改动由 cargo watch 触发，前端不监听 src-tauri
      ignored: ['**/src-tauri/**'],
    },
  },
  resolve: {
    alias: {
      '@pet': fileURLToPath(new URL('./src/pet', import.meta.url)),
      '@render': fileURLToPath(new URL('./src/render', import.meta.url)),
      '@ipc': fileURLToPath(new URL('./src/ipc', import.meta.url)),
    },
  },
})
