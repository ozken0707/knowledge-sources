import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGoogleAuth, type AuthDeps, type GoogleOAuth2, type Session } from './auth'

// v24 4.6: GIS のトークン取得は prompt: 'none' でもウィンドウを開くので、ボタンを押したとき（signIn）以外には呼ばない。
const KEY = 'knowledge-sources.session'
const LAST = 'knowledge-sources.lastEmail'
const HOUR = 3600_000

/** GIS のトークン取得の偽物。呼ばれた prompt を記録する（呼ばれた＝ウィンドウを開こうとした） */
function fakeGis() {
  const requests: { prompt?: string; login_hint?: string }[] = []
  let seq = 0
  const oauth2: GoogleOAuth2 = {
    initTokenClient(config) {
      return {
        requestAccessToken(overrides) {
          requests.push({ ...overrides })
          queueMicrotask(() => config.callback({ access_token: `token-${++seq}`, expires_in: 3600 }))
        },
      }
    },
  }
  return { oauth2, requests }
}

function setup(stored: Session | null, email = 'me@example.com', lastEmail?: string) {
  const map = new Map<string, string>()
  if (stored) map.set(KEY, JSON.stringify(stored))
  if (lastEmail) map.set(LAST, lastEmail)
  const gis = fakeGis()
  const loadOAuth = vi.fn(async () => gis.oauth2)
  const deps: AuthDeps = {
    loadOAuth,
    storage: {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => void map.set(k, v),
      removeItem: (k) => void map.delete(k),
    },
    now: () => Date.now(),
  }
  const fetchEmail = vi.fn(async () => email)
  const auth = createGoogleAuth('client', fetchEmail, deps)
  const saved = () => JSON.parse(map.get(KEY) ?? 'null') as Session | null
  return { auth, gis, saved, loadOAuth, map }
}

const expired = (): Session => ({ accessToken: 'old', email: 'me@example.com', expiresAt: Date.now() - 2 * HOUR })
const fresh = (msLeft = HOUR): Session => ({ accessToken: 'cur', email: 'me@example.com', expiresAt: Date.now() + msLeft })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-05T10:00:00Z'))
})
afterEach(() => vi.useRealTimers())

describe('自動ではトークンを取りに行かない（ポップアップを開かない）', () => {
  it('起動時に期限切れの記録があっても GIS を呼ばず、ログイン画面（セッションなし）になる', async () => {
    const { auth, gis, loadOAuth } = setup(expired())
    expect(auth.current()).toBeNull()
    await vi.advanceTimersByTimeAsync(HOUR)
    expect(gis.requests).toHaveLength(0)
    expect(loadOAuth).not.toHaveBeenCalled()
  })

  it('開いたまま期限をまたいでも GIS を呼ばない（期限が来たらセッションなし）', async () => {
    const { auth, gis } = setup(fresh())
    expect(auth.current()?.accessToken).toBe('cur')
    await vi.advanceTimersByTimeAsync(2 * HOUR)
    expect(gis.requests).toHaveLength(0)
    expect(auth.current()).toBeNull()
  })

  it('401（invalidate）でも GIS を呼ばず、セッションを捨てる', async () => {
    const { auth, gis, saved } = setup(fresh())
    auth.invalidate()
    await vi.advanceTimersByTimeAsync(HOUR)
    expect(gis.requests).toHaveLength(0)
    expect(auth.current()).toBeNull()
    expect(saved()).toBeNull()
  })

  it('有効な記録があれば、開き直してもログインし直さずに使える（従来どおり）', () => {
    const { auth, gis } = setup(fresh(30 * 60_000))
    expect(auth.current()?.accessToken).toBe('cur')
    expect(gis.requests).toHaveLength(0)
  })
})

describe('ボタンのログイン（ポップアップを開いてよいのはここだけ）', () => {
  it('ログイン画面のボタン: prompt なしで取り、保存してメールを取り直す', async () => {
    const { auth, gis, saved } = setup(expired(), 'other@example.com')
    const s = await auth.signIn()
    expect(s).toEqual({ accessToken: 'token-1', email: 'other@example.com', expiresAt: Date.now() + HOUR })
    // v35 以前の端末: 前回のメールアドレスの記録が無いので、期限切れのセッションの記録から hint を取る
    expect(gis.requests).toEqual([{ prompt: '', login_hint: 'me@example.com' }])
    expect(saved()?.accessToken).toBe('token-1')
  })

  it('アカウントの切り替え: select_account で、hint は渡さない', async () => {
    const { auth, gis } = setup(null, 'me@example.com', 'me@example.com')
    await auth.signIn({ selectAccount: true })
    expect(gis.requests).toEqual([{ prompt: 'select_account' }])
  })

  it('ログアウトは端末のセッションを捨てるだけ', () => {
    const { auth, saved, gis } = setup(fresh())
    auth.signOut()
    expect(auth.current()).toBeNull()
    expect(saved()).toBeNull()
    expect(gis.requests).toHaveLength(0)
  })
})

describe('再ログインは前回のアカウントを login_hint で伝えて、アカウント選択を飛ばす（v36 4.6）', () => {
  it('ログインすると前回のメールアドレスをセッションとは別に覚える', async () => {
    const { auth, map } = setup(null, 'me@example.com')
    await auth.signIn()
    expect(map.get(LAST)).toBe('me@example.com')
  })

  it('401（invalidate）でセッションを捨てても、次のログインは前回のメールアドレスを hint に渡す', async () => {
    const { auth, gis, saved, map } = setup(fresh())
    await auth.signIn() // token-1（hint はセッションの記録から）
    auth.invalidate()
    expect(saved()).toBeNull()
    expect(map.get(LAST)).toBe('me@example.com')
    await auth.signIn()
    expect(gis.requests.at(-1)).toEqual({ prompt: '', login_hint: 'me@example.com' })
  })

  it('記録が何も無い（初めて）ならば hint なし', async () => {
    const { auth, gis } = setup(null)
    await auth.signIn()
    expect(gis.requests).toEqual([{ prompt: '' }])
  })

  it('ログアウトすると前回のメールアドレスも消え、次のログインは hint なし', async () => {
    const { auth, gis, map } = setup(fresh(), 'me@example.com', 'me@example.com')
    auth.signOut()
    expect(map.has(LAST)).toBe(false)
    await auth.signIn()
    expect(gis.requests).toEqual([{ prompt: '' }])
  })

  it('アカウントの切り替え（ログアウト＋選択画面）のあとは、新しいアカウントを覚える', async () => {
    const { auth, gis, map } = setup(fresh(), 'new@example.com', 'me@example.com')
    auth.signOut()
    await auth.signIn({ selectAccount: true })
    expect(gis.requests).toEqual([{ prompt: 'select_account' }])
    expect(map.get(LAST)).toBe('new@example.com')
  })
})
