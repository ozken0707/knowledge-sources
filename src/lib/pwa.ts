// Service Worker の登録と更新（仕様書 3.1）。
// 新しい版は、使っている途中では差し替えない（入力が消えないように）。
// 次回起動時に待っている版があれば、操作が始まる前に差し替えて読み込み直し、更新したことを小さく知らせる。


const VERSION_KEY = 'knowledge-sources.appVersion'
const UPDATED_FLAG = 'knowledge-sources.justUpdated'

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
        scope: import.meta.env.BASE_URL,
      })
      // 起動時点で新しい版が待っていれば、すぐ差し替える（まだ操作は始まっていない）
      if (reg.waiting && navigator.serviceWorker.controller) {
        let reloaded = false
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (reloaded) return
          reloaded = true
          sessionStorage.setItem(UPDATED_FLAG, '1')
          location.reload()
        })
        reg.waiting.postMessage({ type: 'SKIP_WAITING' })
        return
      }
      // 新しい版があるか確かめる（見つかったら待たせ、次回起動時に差し替える）
      void reg.update()
    } catch {
      // 登録できなくてもアプリは動く（キャッシュが効かないだけ）
    }
  })
}

/** 前回起動時と版が変わっていれば true（「新しい版に更新しました」を出す） */
export function consumeUpdatedNotice(): boolean {
  const previous = localStorage.getItem(VERSION_KEY)
  localStorage.setItem(VERSION_KEY, __APP_VERSION__)
  const flagged = sessionStorage.getItem(UPDATED_FLAG) === '1'
  sessionStorage.removeItem(UPDATED_FLAG)
  return flagged || (previous !== null && previous !== __APP_VERSION__)
}
