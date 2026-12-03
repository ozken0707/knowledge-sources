import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// GitHub Pages のプロジェクトサイト（https://ozken0707.github.io/knowledge-sources/）に置くため base を合わせる（仕様書 3.2）
export default defineConfig({
  base: '/knowledge-sources/',
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        // 実装開始前の検証用ページ（指示書 1〜3）。検証が終わったら削除する
        verify: resolve(import.meta.dirname, 'verify.html'),
      },
    },
  },
})
