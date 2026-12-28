// Service Worker の登録と更新（仕様書 3.1）。
// 新しい版は、使っている途中では差し替えない（入力が消えないように）。
// 次回起動時に待っている版があれば、操作が始まる前に差し替えて読み込み直し、更新したことを小さく知らせる。


const VERSION_KEY = 'knowledge-sources.appVersion'
const UPDATED_FLAG = 'knowledge-sources.justUpdated'

/** 待っている版があるかの確認を、これより長くは待たない */
export const UPDATE_CHECK_MS = 1_000
/** 差し替えを始めたあと、読み込み直しが来るまで待つ上限（来なければ今の版で続ける） */
export const REPLACE_WAIT_MS = 5_000

type SwContainer = Pick<ServiceWorkerContainer, 'getRegistration' | 'controller' | 'addEventListener'>

/**
 * 起動時点で新しい版が待っていれば、差し替えて読み込み直す（まだ操作は始まっていない）。
 * 終わるのは「このまま使ってよい」と決まったとき。自動ログインの窓は、これを待ってから開く（読み込み直しで2回開かないように）。
 * 終わったあとは、遅れて見つかった版があっても差し替えない（次回起動時に差し替える）
 */
export function replaceWaitingVersion(sw: SwContainer, scope: string, reload: () => void): Promise<void> {
  return new Promise((resolve) => {
    let done = false
    const finish = () => {
      done = true
      clearTimeout(timer)
      resolve()
    }
    let timer = setTimeout(finish, UPDATE_CHECK_MS)
    sw.getRegistration(scope).then((reg) => {
      if (done) return
      if (!reg?.waiting || !sw.controller) return finish()
      clearTimeout(timer)
      timer = setTimeout(finish, REPLACE_WAIT_MS)
      sw.addEventListener('controllerchange', () => {
        if (done) return
        done = true
        clearTimeout(timer) // 読み込み直すので resolve しない
        reload()
      })
      reg.waiting.postMessage({ type: 'SKIP_WAITING' })
    }, finish)
  })
}

let updateCheck: Promise<void> = Promise.resolve()

/** 新しい版への差し替えがあるかを確かめ終えるまで待つ */
export function waitForUpdateCheck(): Promise<void> {
  return updateCheck
}

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return
  updateCheck = replaceWaitingVersion(navigator.serviceWorker, import.meta.env.BASE_URL, () => {
    sessionStorage.setItem(UPDATED_FLAG, '1')
    location.reload()
  })
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
        scope: import.meta.env.BASE_URL,
      })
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
