import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'path'

export default defineConfig({
  plugins: [
    vue(),
    {
      name: 'strip-dev-csp',
      apply: 'build',
      transformIndexHtml(html: string) {
        return html.replace(
          "connect-src 'self' ws://127.0.0.1:5173 ws://localhost:5173 http://127.0.0.1:5173 http://localhost:5173;",
          "connect-src 'self';"
        )
      }
    }
  ],
  // Electron 用 file:// 加载，必须用相对路径
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    }
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true
  },
  build: {
    outDir: 'dist',
    // 保留 dist/electron（tsc 产物），避免单独 build:renderer 抹掉主进程
    emptyOutDir: false
  }
})
