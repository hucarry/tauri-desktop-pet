import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

// 监听所有网卡，以便能通过 localhost 或局域网 IP 访问
const host = '0.0.0.0'

export default defineConfig({
  clearScreen: false,
  server: {
    host: host,
    port: 30140,
    strictPort: true,
    hmr: { protocol: 'ws', host, port: 30141 },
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
