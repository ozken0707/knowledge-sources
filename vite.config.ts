import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages のプロジェクトサイト（https://ozken0707.github.io/knowledge-sources/）に置くため base を合わせる（仕様書 3.2）
const BASE = '/knowledge-sources/'

export default defineConfig({
  base: BASE,
  define: {
    // 更新の通知に使う版（ビルド時刻）
    __APP_VERSION__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    react(),
    // PWA（仕様書 3.1）。アプリ本体だけをキャッシュし、データ（Drive API）はキャッシュしない
    VitePWA({
      injectRegister: false, // 登録は src/lib/pwa.ts で行う（差し替えの時機を決めるため）
      registerType: 'prompt', // 新しい版は待たせ、次回起動時に差し替える
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: '知識ソース',
        short_name: '知識ソース',
        description: '知識・勉強ソースへの入り口をまとめる',
        lang: 'ja',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#0969da',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        globIgnores: ['**/verify*'],
        navigateFallback: `${BASE}index.html`,
        navigateFallbackDenylist: [/verify\.html$/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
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
