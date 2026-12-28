// Google ログイン（Google Identity Services のトークン方式）。手本は daynote の src/auth.ts。
// このファイルと returnGate.ts をコピーすれば、ほかのアプリでも同じ形で使える（保存先の名前・スコープ・クライアント ID は引数で受ける。
// アプリごとの処理はここに書かない）。
//
// - アクセストークン（約1時間）は、画面を開いている間だけメモリに持つ。端末に残すのは前回のメールアドレス（lastEmail）だけ
// - 自動で取り直す（refresh・ensureFresh）のは、開いたときと画面に戻ってきたときだけ。操作の途中では呼ばない
// - トークン方式は prompt: 'none' でも小さい窓が一瞬開く。ブラウザに止められることがあるので、呼ぶ側は失敗したらボタン（signIn）に戻す
export interface Session {
  accessToken: string
  email: string
  expiresAt: number
}

export interface Auth {
  /** 有効なセッション（無ければ null） */
  current(): Session | null
  /** 前回ログインしたアカウントのメールアドレス。ログアウトで消える */
  lastEmail(): string | null
  /**
   * ボタンからのログイン。自動の取り直しが残っていても、それを捨てて始める。
   * expectedEmail を渡すと、違うアカウントでログインしたときは使わず WrongAccountError を投げる
   */
  signIn(options?: { selectAccount?: boolean; expectedEmail?: string }): Promise<Session>
  /**
   * ボタンを待たずに、前回のアカウントで取り直す（開いたときに呼ぶ）。取れなければ投げ、手元のトークンはそのまま。
   * REFRESH_TIMEOUT_MS たっても終わらなければ失敗にし、遅れて届いた返事は使わない。続けて呼んでも1回にまとめる
   */
  refresh(): Promise<Session>
  /** 残りが minRemainingMs より短ければ取り直す（戻ってきたときに呼ぶ）。取れなければ投げる */
  ensureFresh(minRemainingMs: number): Promise<void>
  /** API が 401 を返したときに呼ぶ。トークンを捨てる（前回のメールアドレスは残す） */
  invalidate(): void
  signOut(): void
  subscribe(listener: () => void): () => void
}

/** 違うアカウントでログインした（トークンは使わず、前回のメールアドレスも変えない） */
export class WrongAccountError extends Error {
  readonly email: string
  constructor(email: string) {
    super('前回と違うアカウントでログインしました')
    this.name = 'WrongAccountError'
    this.email = email
  }
}

/** 戻ってきたとき、残りがこれより短ければ取り直す */
export const REFRESH_IF_LESS_THAN_MS = 15 * 60_000
/** 自動の取り直しをあきらめるまで */
export const REFRESH_TIMEOUT_MS = 10_000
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

/** 先に読み込んでおく（起動時に呼ぶ。自動の取り直しにも、ボタンですぐ窓を開くのにも要る） */
export function preloadGoogleAuth(): void {
  void loadGis().catch(() => undefined)
}

export interface AuthConfig {
  clientId: string
  scope: string
  /** localStorage の名前の頭（'my-app' なら 'my-app.lastEmail'） */
  storagePrefix: string
  /** トークンの持ち主のメールアドレスを調べる */
  fetchEmail: (accessToken: string) => Promise<string>
}

export interface AuthDeps {
  loadOAuth: () => Promise<GoogleOAuth2>
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  now: () => number
}

const browserDeps = (): AuthDeps => ({ loadOAuth: loadGis, storage: localStorage, now: Date.now })

export function createGoogleAuth(config: AuthConfig, deps: AuthDeps = browserDeps()): Auth {
  const { clientId, scope, fetchEmail } = config
  const { storage, now } = deps
  const lastEmailKey = `${config.storagePrefix}.lastEmail`
  const listeners = new Set<() => void>()
  let session: Session | null = null
  // 端末の記録は最初に1回だけ読む。ほかのタブで別のアカウントに替えても、このタブは開いたときのアカウントのまま取り直す
  let account = storage.getItem(lastEmailKey) || null
  /** いま有効な取得の番号。新しい取得・ログアウトで進め、古い番号の返事は捨てる */
  let attempt = 0
  let signingIn = 0
  let refreshing: Promise<Session> | null = null

  function set(next: Session | null) {
    session = next
    if (next) account = next.email
    listeners.forEach((l) => l())
  }

  function requestToken(oauth2: GoogleOAuth2, prompt: string, loginHint: string | null): Promise<TokenResponse> {
    return new Promise((resolve, reject) => {
      const client = oauth2.initTokenClient({
        client_id: clientId,
        scope,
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
      // login_hint があると、Google はアカウント選択を飛ばす（同意済みなら小さな窓が開いてすぐ閉じる）。
      // ボタンのとき、Google 側でログアウトしているなどなら、Google が選択画面やパスワード入力を出す（アプリでは制御しない）
      client.requestAccessToken(loginHint ? { prompt, login_hint: loginHint } : { prompt })
    })
  }

  /** トークンを取り、持ち主のメールアドレスを調べる。待つたびに check で、まだ有効な取得かを確かめる（古ければ投げる） */
  async function acquire(prompt: string, loginHint: string | null, check: () => void): Promise<Session> {
    const oauth2 = await deps.loadOAuth()
    check() // 遅れて読み込めたときに、あとから窓を開かない
    const r = await requestToken(oauth2, prompt, loginHint)
    check()
    const expiresAt = now() + Number(r.expires_in ?? 3600) * 1000
    const email = await fetchEmail(r.access_token!)
    check()
    return { accessToken: r.access_token!, email, expiresAt }
  }

  function checker(id: number) {
    return () => {
      if (id !== attempt) throw new Error('この取得は取りやめました')
    }
  }

  async function runRefresh(): Promise<Session> {
    if (signingIn > 0) throw new Error('ログインの途中です')
    const expected = account
    if (!expected) throw new Error('前回のアカウントがありません')
    const id = ++attempt
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        if (id === attempt) attempt++
        reject(new Error('返事がありませんでした'))
      }, REFRESH_TIMEOUT_MS)
    })
    try {
      const next = await Promise.race([acquire('none', expected, checker(id)), timeout])
      if (next.email !== expected) throw new WrongAccountError(next.email)
      set(next)
      return next
    } finally {
      clearTimeout(timer)
    }
  }

  function refresh(): Promise<Session> {
    if (refreshing) return refreshing
    const p = runRefresh().finally(() => {
      if (refreshing === p) refreshing = null
    })
    refreshing = p
    return p
  }

  return {
    current() {
      // 期限切れなら null（画面の描画中に呼ばれるので、ここでは状態を変えない）
      return session && session.expiresAt - EXPIRY_MARGIN_MS > now() ? session : null
    },
    lastEmail: () => account,
    async signIn(options) {
      const id = ++attempt
      refreshing = null
      signingIn++
      try {
        // アカウントの切り替えは選択画面を出す（hint は渡さない）。それ以外は前回のアカウントを hint にする
        const next = options?.selectAccount
          ? await acquire('select_account', null, checker(id))
          : await acquire('', account, checker(id))
        if (options?.expectedEmail && next.email !== options.expectedEmail) throw new WrongAccountError(next.email)
        storage.setItem(lastEmailKey, next.email)
        set(next)
        return next
      } finally {
        signingIn--
      }
    },
    refresh,
    async ensureFresh(minRemainingMs) {
      if (session && session.expiresAt - now() >= minRemainingMs) return
      await refresh()
    },
    invalidate() {
      set(null)
    },
    signOut() {
      // 同意の取り消し（revoke）はしない。この端末のトークンと前回のメールアドレスを捨てるだけ
      attempt++
      refreshing = null
      account = null
      storage.removeItem(lastEmailKey)
      set(null)
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
