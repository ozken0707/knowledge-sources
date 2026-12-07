import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// 書体 Noto Sans JP を同梱して全端末で使う（v29。Muse の仕様書 v9 12.12）。
// @fontsource の CSS は文字の範囲（unicode-range）ごとに分割した @font-face で、画面に出た文字を含む分割ファイルだけが読み込まれる。font-display は swap
import '@fontsource/noto-sans-jp/400.css'
import '@fontsource/noto-sans-jp/500.css'
import '@fontsource/noto-sans-jp/700.css'
import './index.css'
import App from './App.tsx'
import { registerServiceWorker } from './lib/pwa'

registerServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
