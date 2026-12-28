import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGoogleAuth, REFRESH_TIMEOUT_MS } from './auth'
import { fakeGis, fakeStorage } from './fakeLogin.testutil'
import { removeOldSession } from './oldSession'
import { createStartup } from './startup'

const LAST = 'knowledge-sources.lastEmail'
const OLD = 'knowledge-sources.session'
const ME = 'me@example.com'

function setup(stored: Record<string, string>, { email = ME, online = true, waitForUpdateCheck = async () => {} } = {}) {
  const { storage, map } = fakeStorage(stored)
  removeOldSession(storage)
  const gis = fakeGis()
  const auth = createGoogleAuth(
    { clientId: 'client', scope: 'scope', storagePrefix: 'knowledge-sources', fetchEmail: async () => email },
    { loadOAuth: async () => gis.oauth2, storage, now: () => Date.now() },
  )
  const net = { online, connect: () => {} }
  const log = vi.fn()
  const startup = createStartup({
    auth,
    waitForUpdateCheck,
    isOnline: () => net.online,
    onOnline: (l) => {
      net.connect = () => {
        net.online = true
        l()
      }
    },
    log,
  })
  return { auth, startup, gis, map, net, log }
}
const settle = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => void vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('開いたときの自動ログイン', () => {
  it('前回のアカウントがあれば、prompt: none と login_hint で1回だけ取りに行く（start が2回呼ばれても）', async () => {
    const { auth, startup, gis } = setup({ [LAST]: ME })
    expect(startup.state()).toBe('checking')
    startup.start()
    startup.start()
    await settle()
    startup.start()
    await settle()
    expect(gis.requests).toEqual([{ prompt: 'none', login_hint: ME }])
    expect(startup.state()).toBe('done')
    expect(auth.current()?.email).toBe(ME)
  })

  it('前回のアカウントが無ければ取りに行かず、はじめからログイン画面', async () => {
    const { startup, gis } = setup({})
    expect(startup.state()).toBe('done')
    startup.start()
    await settle()
    expect(gis.requests).toHaveLength(0)
  })

  it.each(['popup_failed_to_open', 'popup_closed', 'hang'] as const)('%s ならログイン画面になり、ボタンでログインできる', async (mode) => {
    const { auth, startup, gis, log } = setup({ [LAST]: ME })
    gis.mode = mode
    startup.start()
    await vi.advanceTimersByTimeAsync(REFRESH_TIMEOUT_MS - 1)
    expect(startup.state()).toBe(mode === 'hang' ? 'checking' : 'done')
    await vi.advanceTimersByTimeAsync(1)
    expect(startup.state()).toBe('done')
    expect(auth.current()).toBeNull()
    expect(log).toHaveBeenCalledOnce()
    gis.mode = 'ok'
    await auth.signIn()
    expect(auth.current()?.accessToken).toBe('token-2')
  })

  it('違うアカウントが返ったらログイン画面', async () => {
    const { auth, startup } = setup({ [LAST]: ME }, { email: 'other@example.com' })
    startup.start()
    await settle()
    expect(startup.state()).toBe('done')
    expect(auth.current()).toBeNull()
  })

  it('新しい版への差し替えを確かめ終えるまで、取りに行かない', async () => {
    let checked = () => {}
    const { startup, gis } = setup({ [LAST]: ME }, { waitForUpdateCheck: () => new Promise((r) => (checked = r)) })
    startup.start()
    await settle()
    expect(gis.requests).toHaveLength(0)
    checked()
    await settle()
    expect(gis.requests).toHaveLength(1)
  })
})

describe('電波がないとき', () => {
  it('取りに行かず offline。つながったら1回だけ自動でやり直す', async () => {
    const { auth, startup, gis, net } = setup({ [LAST]: ME }, { online: false })
    startup.start()
    await settle()
    expect(startup.state()).toBe('offline')
    expect(gis.requests).toHaveLength(0)
    net.connect()
    net.connect()
    await settle()
    expect(gis.requests).toHaveLength(1)
    expect(startup.state()).toBe('done')
    expect(auth.current()?.email).toBe(ME)
  })

  it('自動のやり直しのあと、また切れたら、次は再試行のボタンだけ', async () => {
    const { startup, gis, net } = setup({ [LAST]: ME }, { online: false })
    startup.start()
    await settle()
    gis.mode = 'popup_closed'
    net.connect()
    net.online = false
    await settle()
    expect(startup.state()).toBe('offline')
    net.connect()
    await settle()
    expect(gis.requests).toHaveLength(1)
    gis.mode = 'ok'
    startup.retry()
    await settle()
    expect(gis.requests).toHaveLength(2)
    expect(startup.state()).toBe('done')
  })
})

describe('前の版が残した記録', () => {
  const old = JSON.stringify({ accessToken: 'old', email: 'old@example.com', expiresAt: 1 })

  it('消して、メールアドレスは lastEmail へ引き継ぐ', () => {
    const { auth, map } = setup({ [OLD]: old })
    expect([...map]).toEqual([[LAST, 'old@example.com']])
    expect(auth.lastEmail()).toBe('old@example.com')
  })

  it('lastEmail があれば上書きしない。壊れた記録も消す', () => {
    expect([...setup({ [OLD]: old, [LAST]: ME }).map]).toEqual([[LAST, ME]])
    expect(setup({ [OLD]: '{' }).map.size).toBe(0)
  })
})
