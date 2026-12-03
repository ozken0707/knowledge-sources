// 実装前の検証ページ（指示書 1〜3）。アプリ本体からは使わない。検証が終わったら削除する。
// 1. Drive の条件付き更新（etag／If-Match）が使えるか
// 2. iPad の「ホーム画面に追加」版で Google ログインが動くか（ポップアップ／リダイレクトの両方）
// 3. OAuth「テスト」状態で約7日後に再同意が出るか（初回ログイン日時を記録して経過日数を出す）

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const CONSENT_KEY = 'verify.firstLoginAt'
const TEST_FILE_NAME = 'knowledge-sources-verify-test.json'

const $ = (id: string) => document.getElementById(id) as HTMLElement
const logEl = $('log')
let accessToken: string | null = null

function log(label: string, value?: unknown) {
  const time = new Date().toISOString()
  const body = value === undefined ? '' : ' ' + (typeof value === 'string' ? value : JSON.stringify(value))
  logEl.textContent += `[${time}] ${label}${body}\n`
}

// ---- 環境 ----
const standalone =
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true
$('env').textContent = `表示: ${standalone ? 'スタンドアロン（ホーム画面から起動）' : 'ブラウザ'} / ${navigator.userAgent}`
log('環境', { standalone, userAgent: navigator.userAgent })
if (!CLIENT_ID) log('エラー', 'VITE_GOOGLE_CLIENT_ID が設定されていません')

// ---- ログイン ----
type TokenResponse = { access_token?: string; error?: string; error_description?: string }
type GoogleOAuth2 = {
  initTokenClient(c: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: unknown) => void }): {
    requestAccessToken(o?: { prompt?: string }): void
  }
}
declare global {
  interface Window { google?: { accounts: { oauth2: GoogleOAuth2 } } }
}

function loadGis(): Promise<GoogleOAuth2> {
  if (window.google) return Promise.resolve(window.google.accounts.oauth2)
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.onload = () => resolve(window.google!.accounts.oauth2)
    s.onerror = () => reject(new Error('Google Identity Services の読み込みに失敗'))
    document.head.appendChild(s)
  })
}

async function onToken(token: string, method: string) {
  accessToken = token
  log(`ログイン成功（${method}）`)
  try {
    const about = await driveFetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)')
    const data = (await about.json()) as { user: { emailAddress: string } }
    $('account').textContent = data.user.emailAddress
  } catch (e) {
    log('アカウント取得エラー', String(e))
  }
  recordConsent()
  ;($('run-etag') as HTMLButtonElement).disabled = false
}

$('login-popup').addEventListener('click', async () => {
  if (!CLIENT_ID) return
  try {
    const oauth2 = await loadGis()
    const client = oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (r) => {
        if (r.access_token) void onToken(r.access_token, 'ポップアップ')
        else log('ログイン失敗（ポップアップ）', r)
      },
      error_callback: (e) => log('ログイン失敗（ポップアップ）', String((e as { type?: string }).type ?? e)),
    })
    client.requestAccessToken({ prompt: '' })
  } catch (e) {
    log('ログイン失敗（ポップアップ）', String(e))
  }
})

const redirectUri = location.origin + location.pathname
$('login-redirect').addEventListener('click', () => {
  if (!CLIENT_ID) return
  const state = crypto.randomUUID()
  sessionStorage.setItem('verify.state', state)
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'token',
    scope: SCOPE,
    include_granted_scopes: 'true',
    state,
  })
  location.href = `https://accounts.google.com/o/oauth2/v2/auth?${params}`
})

// リダイレクトから戻ってきたとき
if (location.hash.includes('access_token=') || location.hash.includes('error=')) {
  const p = new URLSearchParams(location.hash.slice(1))
  history.replaceState(null, '', location.pathname)
  if (p.get('state') !== sessionStorage.getItem('verify.state')) {
    log('ログイン失敗（リダイレクト）', 'state が一致しません')
  } else if (p.get('access_token')) {
    void onToken(p.get('access_token')!, 'リダイレクト')
  } else {
    log('ログイン失敗（リダイレクト）', p.get('error') ?? '')
  }
}

// ---- 再同意（指示書 3）----
function recordConsent() {
  const now = new Date()
  let first = localStorage.getItem(CONSENT_KEY)
  if (!first) {
    first = now.toISOString()
    localStorage.setItem(CONSENT_KEY, first)
  }
  const days = ((now.getTime() - new Date(first).getTime()) / 86400000).toFixed(1)
  const text = `この端末での初回ログイン: ${first} / 経過 ${days} 日。7日を過ぎたら再ログインして、同意画面が出たかを記録してください。`
  $('consent').textContent = text
  log('再同意の記録', { firstLoginAt: first, elapsedDays: Number(days) })
}
$('clear-consent').addEventListener('click', () => {
  localStorage.removeItem(CONSENT_KEY)
  $('consent').textContent = '記録を消しました'
})

// ---- Drive の条件付き更新（指示書 1）----
async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${accessToken}`)
  return fetch(url, { ...init, headers })
}

async function expectOk(res: Response, label: string) {
  if (!res.ok) throw new Error(`${label}: HTTP ${res.status} ${await res.text()}`)
  return res.json()
}

type Result = { name: string; expected: string; status: number; pass: boolean }

async function runEtagTest() {
  const results: Result[] = []
  const summary = $('etag-summary')
  summary.textContent = '実行中…'
  let fileId: string | null = null
  try {
    // テスト用ファイルを作る（drive.file のため、このアプリが作ったファイルだけが対象）
    const boundary = 'verify' + Date.now()
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      JSON.stringify({ name: TEST_FILE_NAME, mimeType: 'application/json' }) +
      `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n` +
      JSON.stringify({ step: 0 }) +
      `\r\n--${boundary}--`
    const created = (await expectOk(
      await driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,version,headRevisionId', {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      }),
      '作成',
    )) as { id: string; version: string }
    fileId = created.id
    log('テストファイル作成', created)

    // v3 の GET で ETag ヘッダーが読めるか（CORS で見えない場合がある）
    const v3get = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=version,headRevisionId`)
    const v3Etag = v3get.headers.get('ETag')
    log('v3 GET', { status: v3get.status, etagHeader: v3Etag, body: await v3get.json() })

    // v2 の GET で etag（本文）を取る
    const meta1 = (await expectOk(
      await driveFetch(`https://www.googleapis.com/drive/v2/files/${fileId}?fields=etag,version,headRevisionId`),
      'v2 GET',
    )) as { etag: string; version: string }
    log('v2 GET', meta1)
    const etag1 = meta1.etag

    // A. v2: 正しい etag で If-Match → 成功するはず
    const a = await driveFetch(`https://www.googleapis.com/upload/drive/v2/files/${fileId}?uploadType=media&fields=etag,version,headRevisionId`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'If-Match': etag1 },
      body: JSON.stringify({ step: 'A' }),
    })
    const aBody = await a.text()
    log('A. v2 PUT 正しい etag', { status: a.status, body: aBody })
    results.push({ name: 'A. v2 正しい etag', expected: '200', status: a.status, pass: a.status === 200 })

    // B. v2: 古い etag で If-Match → 412 なら条件付き更新が効いている
    const b = await driveFetch(`https://www.googleapis.com/upload/drive/v2/files/${fileId}?uploadType=media&fields=etag,version`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'If-Match': etag1 },
      body: JSON.stringify({ step: 'B' }),
    })
    log('B. v2 PUT 古い etag', { status: b.status, body: await b.text() })
    results.push({ name: 'B. v2 古い etag', expected: '412', status: b.status, pass: b.status === 412 })

    // C. v3: 古い etag で If-Match → 412 なら v3 も効く。200 なら v3 は無視している
    const c = await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media&fields=version,headRevisionId`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'If-Match': etag1 },
      body: JSON.stringify({ step: 'C' }),
    })
    log('C. v3 PATCH 古い etag', { status: c.status, body: await c.text() })
    results.push({ name: 'C. v3 古い etag', expected: '412', status: c.status, pass: c.status === 412 })

    // D. v3: 存在しえない etag で If-Match → 412 なら v3 も効く
    const d = await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media&fields=version`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'If-Match': '"definitely-not-the-current-etag"' },
      body: JSON.stringify({ step: 'D' }),
    })
    log('D. v3 PATCH でたらめな etag', { status: d.status, body: await d.text() })
    results.push({ name: 'D. v3 でたらめな etag', expected: '412', status: d.status, pass: d.status === 412 })

    // 書き込みごとに version が増えるか（条件付き更新が使えないときの検知手段）
    const meta2 = (await expectOk(
      await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=version,headRevisionId`),
      'v3 GET（最後）',
    )) as { version: string }
    log('最後の version', { before: created.version, after: meta2.version })
  } catch (e) {
    log('エラー', String(e))
  } finally {
    if (fileId) {
      const del = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, { method: 'DELETE' })
      log('テストファイル削除', { status: del.status })
    }
  }
  log('結果', results)
  summary.innerHTML = results
    .map((r) => `<span class="${r.pass ? 'ok' : 'ng'}">${r.pass ? '期待どおり' : '期待と違う'}</span> ${r.name}: HTTP ${r.status}（期待 ${r.expected}）`)
    .join('<br>')
}

$('run-etag').addEventListener('click', () => void runEtagTest())

$('copy-log').addEventListener('click', async () => {
  await navigator.clipboard.writeText(logEl.textContent ?? '')
  log('記録をコピーしました')
})
