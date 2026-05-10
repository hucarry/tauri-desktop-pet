import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

// Tauri 期望前端 dev server 在固定端口
const host = process.env.TAURI_DEV_HOST

export default defineConfig({
  clearScreen: false,
  server: {
    host: host || '127.0.0.1',
    port: 1420,
    strictPort: true,
    hmr: host
      ? { protocol: 'ws', host, port: 1421 }
      : undefined,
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
