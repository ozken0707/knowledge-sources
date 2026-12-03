// 認証（仕様書 3.2・4.6）。インターフェースの裏に置き、移行時は実装を差し替える。
// Google 実装はポップアップ方式（Google Identity Services のトークン取得）。iPad のホーム画面版でも動くことを確認済み（仕様書 v6 4.6）。
// アクセストークンは約1時間で切れる。切れたら画面は入力を保持したまま再ログインを促す。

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
  /** API が 401 を返したときに呼ぶ。セッションを捨てる */
  invalidate(): void
  signOut(): void
  subscribe(listener: () => void): () => void
}

const STORAGE_KEY = 'knowledge-sources.session'
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const EXPIRY_MARGIN_MS = 60_000

type TokenResponse = { access_token?: string; expires_in?: number | string; error?: string; error_description?: string }
interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void
}
interface GoogleOAuth2 {
  initTokenClient(config: {
    client_id: string
    scope: string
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

export function createGoogleAuth(clientId: string, fetchEmail: (accessToken: string) => Promise<string>): Auth {
  const listeners = new Set<() => void>()
  let session: Session | null = restore()

  function restore(): Session | null {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Session | null
      return s && s.expiresAt - EXPIRY_MARGIN_MS > Date.now() ? s : null
    } catch {
      return null
    }
  }
  function set(next: Session | null) {
    session = next
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    else localStorage.removeItem(STORAGE_KEY)
    listeners.forEach((l) => l())
  }

  function requestToken(oauth2: GoogleOAuth2, prompt: string): Promise<TokenResponse> {
    return new Promise((resolve, reject) => {
      const client = oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPE,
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

  return {
    current() {
      // 期限切れなら null（画面の描画中に呼ばれるので、ここでは状態を変えない）
      return session && session.expiresAt - EXPIRY_MARGIN_MS > Date.now() ? session : null
    },
    async signIn(options) {
      const oauth2 = await loadGis()
      const r = await requestToken(oauth2, options?.selectAccount ? 'select_account' : '')
      const accessToken = r.access_token!
      const email = await fetchEmail(accessToken)
      const next = { accessToken, email, expiresAt: Date.now() + Number(r.expires_in ?? 3600) * 1000 }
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
