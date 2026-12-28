// テスト用の、偽の Google の部品と localStorage
import type { GoogleOAuth2 } from './auth'

type Config = Parameters<GoogleOAuth2['initTokenClient']>[0]

/** 呼ばれた prompt と login_hint を記録する（呼ばれた＝窓を開こうとした）。mode で返事を決める（hang は reply を呼ぶまで返事をしない） */
export function fakeGis() {
  const requests: { prompt?: string; login_hint?: string }[] = []
  const configs: Config[] = []
  const reply = (i: number) => configs[i].callback({ access_token: `token-${i + 1}`, expires_in: 3600 })
  const gis = {
    mode: 'ok' as 'ok' | 'hang' | 'popup_failed_to_open' | 'popup_closed',
    requests,
    reply,
    oauth2: {
      initTokenClient: (config) => ({
        requestAccessToken(overrides) {
          requests.push({ ...overrides })
          const i = configs.push(config) - 1
          const { mode } = gis
          if (mode === 'ok') queueMicrotask(() => reply(i))
          else if (mode !== 'hang') queueMicrotask(() => config.error_callback?.({ type: mode }))
        },
      }),
    } as GoogleOAuth2,
  }
  return gis
}

export function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial))
  const storage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  }
  return { storage, map }
}
