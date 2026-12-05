// 認証（仕様書 3.2・4.6）。インターフェースの裏に置き、移行時は実装を差し替える。
// Google 実装はポップアップ方式（Google Identity Services のトークン取得）。iPad のホーム画面版でも動くことを確認済み（仕様書 v6 4.6）。
// アクセストークンは約1時間で切れる。切れる前後に画面を出さないトークン取得（prompt: 'none'）で取り直す（サイレント更新、仕様書 v23 4.6）。
// サイレント更新は 起動時・期限の数分前・API の 401 の3つの時機だけ、1つのトークンにつき限られた回数だけ試す。
// 失敗したら、起動時はログイン画面、使っている途中は入力を保持したまま再ログインを促す（従来どおり）。

export interface Session {
  accessToken: string
  email: string
  expiresAt: number
}

export interface Auth {
  /** 有効なセッション（無ければ null） */
  current(): Session | null
  /** ログイン。ポップアップを開くため、ボタンを押したときに呼ぶこと */
  signIn(options?: { selectAccount?: boolean }): Promise<Session>
  /** 期限切れのセッションの記録が端末に残っているか（起動時のサイレント更新を試すかどうか） */
  hasExpiredRecord(): boolean
  /**
   * サイレント更新（画面を出さないトークン取得）。成功したら新しいセッション、試さなかった・失敗したら null。
   * 同じ時機（reason）では1つのトークンにつき決まった回数しか試さない。失敗の直後は時機によらず試さない
   */
  refreshSilently(reason: RefreshReason): Promise<Session | null>
  /** セッションを捨てる（サイレント更新でも取り直せなかったとき） */
  invalidate(): void
  signOut(): void
  subscribe(listener: () => void): () => void
}

const STORAGE_KEY = 'knowledge-sources.session'
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const EXPIRY_MARGIN_MS = 60_000
/** 期限のこれだけ前にサイレント更新を試す（開いている間） */
export const RENEW_BEFORE_MS = 5 * 60_000
/** 期限前の2回目は、1回目からこれだけあける */
const RENEW_RETRY_GAP_MS = 2 * 60_000
/** サイレント更新が失敗したら、これだけの間は時機によらず試さない */
export const FAILURE_COOLDOWN_MS = 60_000
/** 画面を出さないはずの取得が戻らないときに諦めるまで */
const SILENT_TIMEOUT_MS = 20_000

export type RefreshReason = 'startup' | 'scheduled' | 'unauthorized'
/** 1つのトークン（1回の期限切れ）につき、時機ごとに試す回数の上限 */
export const MAX_ATTEMPTS: Record<RefreshReason, number> = { startup: 1, scheduled: 2, unauthorized: 1 }

type TokenResponse = { access_token?: string; expires_in?: number | string; error?: string; error_description?: string }
interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void
}
export interface GoogleOAuth2 {
  initTokenClient(config: {
    client_id: string
    scope: string
    login_hint?: string
    callback: (r: TokenResponse) => void
    error_callback?: (e: { type?: string; message?: string }) => void
  }): TokenClient
}
declare global {
  interface Window {
    google?: { accounts: { oauth2: GoogleOAuth2 } }
  }
}

let gisPromise: Promise<GoogleOAuth2> | null = null
function loadGis(): Promise<GoogleOAuth2> {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google.accounts.oauth2)
  gisPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => resolve(window.google!.accounts.oauth2)
    s.onerror = () => {
      gisPromise = null
      reject(new Error('Google ログインの読み込みに失敗しました。通信を確認してください'))
    }
    document.head.appendChild(s)
  })
  return gisPromise
}

/** ログイン画面を出す前に読み込んでおく（ボタンを押したときにすぐポップアップを開けるように） */
export function preloadGoogleAuth(): void {
  void loadGis().catch(() => undefined)
}

export interface AuthDeps {
  loadOAuth: () => Promise<GoogleOAuth2>
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  now: () => number
  /** 画面が見えるようになったときに呼ぶ（ホーム画面版・タブの切り替えから戻ったとき） */
  onVisible: (listener: () => void) => void
}

const browserDeps = (): AuthDeps => ({
  loadOAuth: loadGis,
  storage: localStorage,
  now: Date.now,
  onVisible: (listener) =>
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && listener()),
})

export function createGoogleAuth(
  clientId: string,
  fetchEmail: (accessToken: string) => Promise<string>,
  deps: AuthDeps = browserDeps(),
): Auth {
  const { storage, now } = deps
  const listeners = new Set<() => void>()
  /** 端末に残っている記録。期限切れでも持っておく（起動時のサイレント更新とアカウントの手がかりに使う） */
  let record: Session | null = restore()
  /** トークンごとの、時機別の試した回数 */
  let attempts: { token: string; counts: Record<RefreshReason, number>; lastScheduledAt: number } | null = null
  let lastFailureAt = -Infinity
  let inFlight: Promise<Session | null> | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  const valid = (s: Session | null) => (s && s.expiresAt - EXPIRY_MARGIN_MS > now() ? s : null)

  function restore(): Session | null {
    try {
      const s = JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null') as Session | null
      return s && typeof s.accessToken === 'string' && typeof s.expiresAt === 'number' ? s : null
    } catch {
      return null
    }
  }
  function set(next: Session | null) {
    record = next
    if (next) storage.setItem(STORAGE_KEY, JSON.stringify(next))
    else storage.removeItem(STORAGE_KEY)
    schedule()
    listeners.forEach((l) => l())
  }

  /** 期限の数分前にサイレント更新を試す予約。セッションが変わるたびに置き直す */
  function schedule() {
    clearTimeout(timer)
    timer = undefined
    const s = valid(record)
    if (!s) return
    const counts = countsFor(s.accessToken)
    if (counts.scheduled >= MAX_ATTEMPTS.scheduled) return
    const at = counts.scheduled === 0 ? s.expiresAt - RENEW_BEFORE_MS : attempts!.lastScheduledAt + RENEW_RETRY_GAP_MS
    timer = setTimeout(() => void refreshSilently('scheduled'), Math.max(0, at - now()))
  }

  function countsFor(token: string) {
    if (attempts?.token !== token) attempts = { token, counts: { startup: 0, scheduled: 0, unauthorized: 0 }, lastScheduledAt: 0 }
    return attempts.counts
  }

  function requestToken(oauth2: GoogleOAuth2, prompt: string, loginHint?: string): Promise<TokenResponse> {
    return new Promise((resolve, reject) => {
      const client = oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        ...(loginHint ? { login_hint: loginHint } : {}),
        callback: (r) => (r.access_token ? resolve(r) : reject(new Error(r.error_description || r.error || 'ログインできませんでした'))),
        error_callback: (e) =>
          reject(
            new Error(
              e.type === 'popup_closed'
                ? 'ログインの画面が閉じられました'
                : e.type === 'popup_failed_to_open'
                  ? 'ログインの画面を開けませんでした（ポップアップがブロックされていないか確認してください）'
                  : e.message || 'ログインできませんでした',
            ),
          ),
      })
      client.requestAccessToken({ prompt })
    })
  }

  async function sessionFrom(r: TokenResponse): Promise<Session> {
    const accessToken = r.access_token!
    // メールアドレスは毎回取り直す（表示中のアカウントを実際のものと合わせる）
    const email = await fetchEmail(accessToken)
    return { accessToken, email, expiresAt: now() + Number(r.expires_in ?? 3600) * 1000 }
  }

  function refreshSilently(reason: RefreshReason): Promise<Session | null> {
    // 同時に頼まれたら、走っている1回を共有する
    if (inFlight) return inFlight
    const base = record
    if (!base) return Promise.resolve(null)
    if (now() - lastFailureAt < FAILURE_COOLDOWN_MS) return Promise.resolve(null)
    const counts = countsFor(base.accessToken)
    if (counts[reason] >= MAX_ATTEMPTS[reason]) return Promise.resolve(null)
    counts[reason]++
    if (reason === 'scheduled') attempts!.lastScheduledAt = now()

    inFlight = (async () => {
      try {
        const oauth2 = await deps.loadOAuth()
        const r = await withTimeout(requestToken(oauth2, 'none', base.email || undefined), SILENT_TIMEOUT_MS)
        const next = await sessionFrom(r)
        // 待っている間にログアウト・別の操作でセッションが変わっていたら採用しない
        if (record !== base) return null
        // 使っている途中に別のアカウントへ変わるのは採用しない（再ログインの画面で知らせる）
        if (reason !== 'startup' && base.email && next.email !== base.email) throw new Error('account changed')
        set(next)
        return next
      } catch {
        lastFailureAt = now()
        if (record === base) schedule() // 期限前の2回目の予約（回数が残っていれば）
        return null
      } finally {
        inFlight = null
      }
    })()
    return inFlight
  }

  deps.onVisible(() => {
    // 眠っていた間はタイマーが止まることがある。見えるようになったら、期限が近ければ取り直す
    const s = record
    if (s && s.expiresAt - RENEW_BEFORE_MS <= now()) void refreshSilently('scheduled')
  })
  schedule()

  return {
    current() {
      // 期限切れなら null（画面の描画中に呼ばれるので、ここでは状態を変えない）
      return valid(record)
    },
    hasExpiredRecord() {
      return !!record && !valid(record)
    },
    refreshSilently,
    async signIn(options) {
      const oauth2 = await deps.loadOAuth()
      const r = await requestToken(oauth2, options?.selectAccount ? 'select_account' : '')
      const next = await sessionFrom(r)
      set(next)
      return next
    },
    invalidate() {
      set(null)
    },
    signOut() {
      // 同意の取り消し（revoke）はしない。この端末のセッションを捨てるだけ
      set(null)
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms)
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    )
  })
}
