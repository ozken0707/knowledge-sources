import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGoogleAuth, REFRESH_IF_LESS_THAN_MS, REFRESH_TIMEOUT_MS, WrongAccountError, type GoogleOAuth2 } from './auth'
import { fakeGis, fakeStorage } from './fakeLogin.testutil'

const LAST = 'my-app.lastEmail'
const HOUR = 3600_000
const ME = 'me@example.com'

function setup({ lastEmail, email = ME }: { lastEmail?: string; email?: string } = {}) {
  const { storage, map } = fakeStorage(lastEmail ? { [LAST]: lastEmail } : {})
  const gis = fakeGis()
  const loadOAuth = vi.fn(async (): Promise<GoogleOAuth2> => gis.oauth2)
  const fetchEmail = vi.fn(async () => email)
  const auth = createGoogleAuth(
    { clientId: 'client', scope: 'scope', storagePrefix: 'my-app', fetchEmail },
    { loadOAuth, storage, now: () => Date.now() },
  )
  return { auth, gis, map, loadOAuth, fetchEmail }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-28T10:00:00Z'))
})
afterEach(() => vi.useRealTimers())

describe('ボタンのログイン', () => {
  it('トークンはメモリだけに持ち、端末に残すのはメールアドレスだけ', async () => {
    const { auth, gis, map } = setup()
    expect(await auth.signIn()).toEqual({ accessToken: 'token-1', email: ME, expiresAt: Date.now() + HOUR })
    expect(gis.requests).toEqual([{ prompt: '' }])
    expect(auth.current()?.accessToken).toBe('token-1')
    expect([...map]).toEqual([[LAST, ME]])
    await auth.refresh()
    expect([...map]).toEqual([[LAST, ME]])
  })

  it('前回のアカウントを login_hint で伝える。401 でトークンを捨てても残る', async () => {
    const { auth, gis } = setup()
    await auth.signIn()
    auth.invalidate()
    expect(auth.current()).toBeNull()
    await auth.signIn()
    expect(gis.requests.at(-1)).toEqual({ prompt: '', login_hint: ME })
  })

  it('ログアウトで前回のアカウントを消す。切り替えは選択画面を出し、hint を渡さない', async () => {
    const { auth, gis, map } = setup({ lastEmail: ME, email: 'new@example.com' })
    auth.signOut()
    expect(map.size).toBe(0)
    expect(auth.lastEmail()).toBeNull()
    await auth.signIn({ selectAccount: true })
    expect(gis.requests).toEqual([{ prompt: 'select_account' }])
    expect(map.get(LAST)).toBe('new@example.com')
  })

  it('再ログインで違うアカウントを選んだら使わず、前回のアカウントも変えない', async () => {
    const { auth, map } = setup({ lastEmail: ME, email: 'other@example.com' })
    await expect(auth.signIn({ expectedEmail: ME })).rejects.toThrow(WrongAccountError)
    expect(auth.current()).toBeNull()
    expect(auth.lastEmail()).toBe(ME)
    expect(map.get(LAST)).toBe(ME)
  })
})

describe('自動の取り直し', () => {
  it('prompt: none と login_hint で取る。続けて呼んでも1回', async () => {
    const { auth, gis } = setup({ lastEmail: ME })
    const [a, b] = await Promise.all([auth.refresh(), auth.refresh()])
    expect(a).toBe(b)
    expect(gis.requests).toEqual([{ prompt: 'none', login_hint: ME }])
  })

  it('前回のアカウントが無ければ取りに行かない', async () => {
    const { auth, gis } = setup()
    await expect(auth.refresh()).rejects.toThrow()
    expect(gis.requests).toHaveLength(0)
  })

  it('違うアカウントが返ったら使わない', async () => {
    const { auth, map } = setup({ lastEmail: ME, email: 'other@example.com' })
    await expect(auth.refresh()).rejects.toThrow(WrongAccountError)
    expect(auth.current()).toBeNull()
    expect(map.get(LAST)).toBe(ME)
  })

  it('残りが15分以上なら取り直さず、15分より短ければ取り直す', async () => {
    const { auth, gis } = setup({ lastEmail: ME })
    await auth.signIn()
    vi.advanceTimersByTime(HOUR - REFRESH_IF_LESS_THAN_MS)
    await auth.ensureFresh(REFRESH_IF_LESS_THAN_MS)
    expect(gis.requests).toHaveLength(1)
    vi.advanceTimersByTime(1)
    await auth.ensureFresh(REFRESH_IF_LESS_THAN_MS)
    expect(gis.requests.at(-1)).toEqual({ prompt: 'none', login_hint: ME })
    expect(auth.current()?.accessToken).toBe('token-2')
  })

  it('失敗しても、まだ使えるトークンは残る', async () => {
    const { auth, gis } = setup({ lastEmail: ME })
    await auth.signIn()
    vi.advanceTimersByTime(50 * 60_000)
    gis.mode = 'popup_failed_to_open'
    await expect(auth.ensureFresh(REFRESH_IF_LESS_THAN_MS)).rejects.toThrow()
    expect(auth.current()?.accessToken).toBe('token-1')
  })

  it('10秒返事が無ければ失敗にし、遅れて届いた返事は使わない', async () => {
    const { auth, gis } = setup({ lastEmail: ME })
    gis.mode = 'hang'
    const p = auth.refresh()
    const failed = expect(p).rejects.toThrow('返事がありませんでした')
    await vi.advanceTimersByTimeAsync(REFRESH_TIMEOUT_MS)
    await failed
    gis.reply(0)
    await vi.advanceTimersByTimeAsync(0)
    expect(auth.current()).toBeNull()
  })

  it('Google の部品が10秒より遅れて読み込めても、あとから窓を開かない', async () => {
    const { auth, gis, loadOAuth } = setup({ lastEmail: ME })
    loadOAuth.mockImplementation(() => new Promise((r) => setTimeout(() => r(gis.oauth2), REFRESH_TIMEOUT_MS + 5000)))
    const failed = expect(auth.refresh()).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(REFRESH_TIMEOUT_MS + 6000)
    await failed
    expect(gis.requests).toHaveLength(0)
  })

  it('取り直しが残っていてもボタンでログインでき、残っていた返事は使わない', async () => {
    const { auth, gis } = setup({ lastEmail: ME })
    gis.mode = 'hang'
    const failed = expect(auth.refresh()).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(0)
    gis.mode = 'ok'
    const s = await auth.signIn()
    gis.reply(0)
    await failed
    expect(auth.current()).toBe(s)
  })

  it('取り直しの途中でログアウトしたら、返事が来てもログインしない', async () => {
    const { auth, gis } = setup({ lastEmail: ME })
    gis.mode = 'hang'
    const failed = expect(auth.refresh()).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(0)
    auth.signOut()
    gis.reply(0)
    await failed
    expect(auth.current()).toBeNull()
    expect(auth.lastEmail()).toBeNull()
  })

  it('呼ばないかぎり、期限をまたいでも 401 でも取りに行かない', async () => {
    const { auth, gis } = setup({ lastEmail: ME })
    await auth.signIn()
    await vi.advanceTimersByTimeAsync(2 * HOUR)
    expect(auth.current()).toBeNull()
    auth.invalidate()
    await vi.advanceTimersByTimeAsync(HOUR)
    expect(gis.requests).toHaveLength(1)
  })
})
