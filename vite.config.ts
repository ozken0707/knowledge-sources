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
      includeAssets: ['icon-180.png'],
      manifest: {
        name: 'KnowledgeSources',
        short_name: 'KnowledgeSources',
        description: '知識のソースを、テーマとトピックで整理する',
        lang: 'ja',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#ffffff',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
        // 共有からソースを追加する（v30。Muse の仕様書 v9 16.1）。受け口はアプリの入口（GitHub Pages の /knowledge-sources/ の中）。
        // インストールされた PWA のときだけ、Android の Chrome などの「共有」の先に出る。受け取りは src/lib/share.ts
        share_target: {
          action: BASE,
          method: 'GET',
          params: { title: 'share_title', text: 'share_text', url: 'share_url' },
        },
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        globIgnores: ['**/verify*'],
        navigateFallback: `${BASE}index.html`,
        navigateFallbackDenylist: [/verify\.html$/],
        cleanupOutdatedCaches: true,
        // 書体（Noto Sans JP の分割ファイル）は先に保存しない（globPatterns に woff・woff2 を入れない）。
        // 画面で使われて読み込まれたものだけを、ここで端末にキャッシュする（v29。Muse の仕様書 v9 12.12）。
        // ファイル名に中身のハッシュが付くので、一度保存したものは取り直さない（CacheFirst）
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\.woff2?$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'fonts',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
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
