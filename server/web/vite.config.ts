import { resolve } from 'node:path'
import solid from '@solidjs/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  // 相对路径，便于构建产物直接从本地文件系统或服务端相对路径访问
  base: './',
  plugins: [tailwindcss(), solid()],
  server: {
    port: 5273,
    open: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:80',
        changeOrigin: true,
      },
      '/web': {
        target: 'http://127.0.0.1:80',
        changeOrigin: true,
      },
      '/extracted_assets': {
        target: 'http://127.0.0.1:80/web',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: resolve(import.meta.dirname, 'dist'),
    emptyOutDir: true,
    cssCodeSplit: false,
    rolldownOptions: {
      output: {
        codeSplitting: false,
        entryFileNames: 'app.js',
        assetFileNames: 'app[extname]',
      },
    },
  },
})
