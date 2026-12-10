// 認証（仕様書 3.2・4.6）。インターフェースの裏に置き、移行時は実装を差し替える。
// Google 実装はポップアップ方式（Google Identity Services のトークン取得）。iPad のホーム画面版でも動くことを確認済み（仕様書 v6 4.6）。
// アクセストークンは約1時間で切れる。切れたら、起動時はログイン画面、使っている途中は入力を保持したまま再ログインを促す。
// 自動更新はしない（仕様書 v24 4.6）。GIS のトークン取得は prompt: 'none' でも必ず小さなウィンドウ（ポップアップ）を開くため、
// ボタンを押していない時機（起動時・期限前・401）に呼ぶとブラウザにポップアップとして止められ、「ポップアップがブロックされました」が出る。
// GIS のトークン取得を呼ぶのは、ログイン画面などのボタンを押したとき（signIn）だけにする。
// 再ログインでは、前回ログインしたアカウントのメールアドレスを login_hint で Google に伝え、アカウント選択を飛ばす（仕様書 v36 4.6）。
// 前回のメールアドレスはセッションとは別に覚える（401 の invalidate でセッションを捨てても残す）。ログアウトのときは消す。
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
/** 前回ログインしたアカウントのメールアドレス（再ログインの login_hint に使う。セッションとは別に覚える） */
const LAST_EMAIL_KEY = 'knowledge-sources.lastEmail'
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const EXPIRY_MARGIN_MS = 60_000
type TokenResponse = { access_token?: string; expires_in?: number | string; error?: string; error_description?: string }
interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string; login_hint?: string }): void
}
export interface GoogleOAuth2 {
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

export interface AuthDeps {
  loadOAuth: () => Promise<GoogleOAuth2>
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  now: () => number
}

const browserDeps = (): AuthDeps => ({ loadOAuth: loadGis, storage: localStorage, now: Date.now })

export function createGoogleAuth(
  clientId: string,
  fetchEmail: (accessToken: string) => Promise<string>,
  deps: AuthDeps = browserDeps(),
): Auth {
  const { storage, now } = deps
  const listeners = new Set<() => void>()
  let record: Session | null = restore()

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
    if (next) {
      storage.setItem(STORAGE_KEY, JSON.stringify(next))
      storage.setItem(LAST_EMAIL_KEY, next.email)
    } else storage.removeItem(STORAGE_KEY)
    listeners.forEach((l) => l())
  }

  /** 前回ログインしたアカウント。v35 以前の端末には別の記録が無いので、残っているセッションの記録から読む */
  function lastEmail(): string | undefined {
    return storage.getItem(LAST_EMAIL_KEY) || record?.email || undefined
  }

  /** GIS のトークン取得。ウィンドウを開くので、ボタンを押したとき（signIn）からだけ呼ぶ */
  function requestToken(oauth2: GoogleOAuth2, prompt: string, loginHint?: string): Promise<TokenResponse> {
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
      // login_hint があると、Google はアカウント選択を飛ばす（同意済みなら小さなウィンドウが開いてすぐ閉じる）。
      // Google 側でログアウトしているなどのときは、Google が選択画面やパスワード入力を出す（アプリでは制御しない）
      client.requestAccessToken(loginHint ? { prompt, login_hint: loginHint } : { prompt })
    })
  }

  return {
    current() {
      // 期限切れなら null（画面の描画中に呼ばれるので、ここでは状態を変えない）
      return valid(record)
    },
    async signIn(options) {
      const oauth2 = await deps.loadOAuth()
      // アカウントの切り替えは選択画面を出す（hint は渡さない）。それ以外は前回のアカウントを hint にする
      const r = options?.selectAccount
        ? await requestToken(oauth2, 'select_account')
        : await requestToken(oauth2, '', lastEmail())
      // メールアドレスは毎回取り直す（表示中のアカウントを実際のものと合わせる）
      const email = await fetchEmail(r.access_token!)
      const next = { accessToken: r.access_token!, email, expiresAt: now() + Number(r.expires_in ?? 3600) * 1000 }
      set(next)
      return next
    },
    invalidate() {
      // セッションだけ捨てる。前回のメールアドレスは再ログインの hint に使うので残す
      set(null)
    },
    signOut() {
      // 同意の取り消し（revoke）はしない。この端末のセッションと前回のメールアドレスを捨てるだけ
      storage.removeItem(LAST_EMAIL_KEY)
      set(null)
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
