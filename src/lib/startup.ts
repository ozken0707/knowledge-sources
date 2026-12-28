// 開いたときの自動ログイン。前回のアカウントがあれば、ボタンを待たずにトークンを取りに行く。
// 取れなければログイン画面へ（本人は何も押していないので、エラーの文は出さず console.info に残す）。
import type { Auth } from './auth'

/** checking: 取りに行っている / offline: 電波がなく、取りに行っていない / done: 終わった（取れていなければログイン画面） */
export type StartupState = 'checking' | 'offline' | 'done'

export interface Startup {
  state(): StartupState
  /** 何度呼んでも1回だけ始める（開発時の StrictMode で2回呼ばれる） */
  start(): void
  /** 電波がないときの画面の「再試行」 */
  retry(): void
  subscribe(listener: () => void): () => void
}

export interface StartupDeps {
  auth: Pick<Auth, 'lastEmail' | 'refresh'>
  /** 新しい版への差し替えの確認を待つ（読み込み直しの前に窓を開かない） */
  waitForUpdateCheck: () => Promise<void>
  isOnline: () => boolean
  onOnline: (listener: () => void) => void
  log: (message: string) => void
}

export function createStartup({ auth, waitForUpdateCheck, isOnline, onOnline, log }: StartupDeps): Startup {
  const listeners = new Set<() => void>()
  let state: StartupState = auth.lastEmail() ? 'checking' : 'done'
  let started = false
  /** つながったときの自動のやり直しは1回だけ */
  let autoRetried = false

  const set = (next: StartupState) => {
    state = next
    listeners.forEach((l) => l())
  }

  async function run() {
    if (!isOnline()) return set('offline')
    try {
      await auth.refresh()
    } catch (e) {
      log(`自動でログインできませんでした: ${e instanceof Error ? e.message : String(e)}`)
      if (!isOnline()) return set('offline')
    }
    set('done')
  }

  const retry = () => {
    if (state !== 'offline') return
    set('checking')
    void run()
  }

  return {
    state: () => state,
    start() {
      if (started) return
      started = true
      if (state !== 'checking') return
      onOnline(() => {
        if (state !== 'offline' || autoRetried) return
        autoRetried = true
        retry()
      })
      void waitForUpdateCheck().then(run)
    },
    retry,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
