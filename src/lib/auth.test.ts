import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGoogleAuth, FAILURE_COOLDOWN_MS, RENEW_BEFORE_MS, type AuthDeps, type GoogleOAuth2, type Session } from './auth'

const KEY = 'knowledge-sources.session'
const HOUR = 3600_000

/** GIS のトークン取得の偽物。prompt ごとに、成功（新しいトークン）か失敗かを決められる */
function fakeGis() {
  const requests: { prompt?: string; loginHint?: string }[] = []
  let seq = 0
  let silentOk = true
  let silentHang = false
  const oauth2: GoogleOAuth2 = {
    initTokenClient(config) {
      return {
        requestAccessToken(overrides) {
          requests.push({ prompt: overrides?.prompt, loginHint: config.login_hint })
          if (overrides?.prompt === 'none') {
            if (silentHang) return
            if (!silentOk) return void queueMicrotask(() => config.callback({ error: 'interaction_required' }))
          }
          queueMicrotask(() => config.callback({ access_token: `token-${++seq}`, expires_in: 3600 }))
        },
      }
    },
  }
  return {
    oauth2,
    requests,
    silent: () => requests.filter((r) => r.prompt === 'none'),
    setSilentOk: (v: boolean) => (silentOk = v),
    setSilentHang: (v: boolean) => (silentHang = v),
  }
}

function setup(stored: Session | null, email = 'me@example.com') {
  const map = new Map<string, string>()
  if (stored) map.set(KEY, JSON.stringify(stored))
  const gis = fakeGis()
  const visible: (() => void)[] = []
  const deps: AuthDeps = {
    loadOAuth: async () => gis.oauth2,
    storage: {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => void map.set(k, v),
      removeItem: (k) => void map.delete(k),
    },
    now: () => Date.now(),
    onVisible: (l) => void visible.push(l),
  }
  const fetchEmail = vi.fn(async () => email)
  const auth = createGoogleAuth('client', fetchEmail, deps)
  const saved = () => JSON.parse(map.get(KEY) ?? 'null') as Session | null
  return { auth, gis, saved, fetchEmail, becomeVisible: () => visible.forEach((l) => l()) }
}

const expired = (): Session => ({ accessToken: 'old', email: 'me@example.com', expiresAt: Date.now() - 2 * HOUR })
const fresh = (msLeft = HOUR): Session => ({ accessToken: 'cur', email: 'me@example.com', expiresAt: Date.now() + msLeft })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-05T10:00:00Z'))
})
afterEach(() => vi.useRealTimers())

describe('起動時のサイレント更新', () => {
  it('期限切れの記録があれば、prompt: none で取り直して保存し直す（メールも取り直す）', async () => {
    const { auth, gis, saved, fetchEmail } = setup(expired())
    expect(auth.current()).toBeNull()
    expect(auth.hasExpiredRecord()).toBe(true)
    const s = await auth.refreshSilently('startup')
    expect(s?.accessToken).toBe('token-1')
    expect(gis.silent()).toEqual([{ prompt: 'none', loginHint: 'me@example.com' }])
    expect(fetchEmail).toHaveBeenCalledWith('token-1')
    expect(auth.current()?.accessToken).toBe('token-1')
    expect(saved()?.expiresAt).toBe(Date.now() + HOUR)
  })

  it('起動時は実際のアカウントのメールに合わせる', async () => {
    const { auth } = setup(expired(), 'other@example.com')
    expect((await auth.refreshSilently('startup'))?.email).toBe('other@example.com')
  })

  it('失敗したら null（画面はログイン画面へ）。同じ期限切れで起動時の2回目は試さない', async () => {
    const { auth, gis } = setup(expired())
    gis.setSilentOk(false)
    expect(await auth.refreshSilently('startup')).toBeNull()
    vi.advanceTimersByTime(FAILURE_COOLDOWN_MS + 1)
    expect(await auth.refreshSilently('startup')).toBeNull()
    expect(gis.silent()).toHaveLength(1)
  })

  it('戻ってこない（画面を出さずに止まった）ときは時間切れで失敗にする', async () => {
    const { auth, gis } = setup(expired())
    gis.setSilentHang(true)
    const p = auth.refreshSilently('startup')
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await p).toBeNull()
  })

  it('記録がなければ試さない', async () => {
    const { auth, gis } = setup(null)
    expect(auth.hasExpiredRecord()).toBe(false)
    expect(await auth.refreshSilently('startup')).toBeNull()
    expect(gis.requests).toHaveLength(0)
  })
})

describe('開いている間のサイレント更新', () => {
  it('期限の5分前に取り直す。新しいトークンでも次の予約が入り、1時間をまたいで続けられる', async () => {
    const { auth, gis } = setup(fresh())
    await vi.advanceTimersByTimeAsync(HOUR - RENEW_BEFORE_MS - 1)
    expect(gis.silent()).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(auth.current()?.accessToken).toBe('token-1')
    await vi.advanceTimersByTimeAsync(HOUR - RENEW_BEFORE_MS)
    expect(auth.current()?.accessToken).toBe('token-2')
    expect(gis.silent()).toHaveLength(2)
  })

  it('失敗が続いても、1つのトークンにつき2回まで（2分あけて）。それ以上は試さない', async () => {
    const { auth, gis } = setup(fresh())
    gis.setSilentOk(false)
    await vi.advanceTimersByTimeAsync(HOUR - RENEW_BEFORE_MS)
    expect(gis.silent()).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(2 * 60_000)
    expect(gis.silent()).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(HOUR)
    expect(gis.silent()).toHaveLength(2)
    expect(auth.current()).toBeNull()
  })

  it('眠っていて期限が近づいていたら、見えるようになったときに取り直す', async () => {
    const { auth, gis, becomeVisible } = setup(fresh(2 * 60_000))
    becomeVisible()
    await vi.advanceTimersByTimeAsync(0)
    expect(gis.silent()).toHaveLength(1)
    expect(auth.current()?.accessToken).toBe('token-1')
  })

  it('途中で別のアカウントに変わったら採用しない', async () => {
    const { auth } = setup(fresh(), 'other@example.com')
    expect(await auth.refreshSilently('unauthorized')).toBeNull()
    expect(auth.current()?.accessToken).toBe('cur')
  })
})

describe('401 のときのサイレント更新', () => {
  it('1つのトークンにつき1回。失敗の直後は時機によらず試さない', async () => {
    const { auth, gis } = setup(fresh())
    gis.setSilentOk(false)
    expect(await auth.refreshSilently('unauthorized')).toBeNull()
    expect(await auth.refreshSilently('scheduled')).toBeNull() // 失敗の直後
    vi.advanceTimersByTime(FAILURE_COOLDOWN_MS + 1)
    expect(await auth.refreshSilently('unauthorized')).toBeNull() // 同じトークンでは2回目なし
    expect(gis.silent()).toHaveLength(1)
  })

  it('同時に頼まれたら1回にまとめる', async () => {
    const { auth, gis } = setup(fresh())
    const [a, b] = await Promise.all([auth.refreshSilently('unauthorized'), auth.refreshSilently('scheduled')])
    expect(a?.accessToken).toBe('token-1')
    expect(b).toBe(a)
    expect(gis.silent()).toHaveLength(1)
  })

  it('ログアウトしたら試さない。ボタンのログインはこれまでどおり', async () => {
    const { auth, gis } = setup(fresh())
    auth.signOut()
    expect(await auth.refreshSilently('unauthorized')).toBeNull()
    const s = await auth.signIn()
    expect(s.accessToken).toBe('token-1')
    expect(gis.requests).toEqual([{ prompt: '', loginHint: undefined }])
  })
})
