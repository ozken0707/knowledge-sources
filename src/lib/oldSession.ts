// 前の版が端末に残したログインの記録（トークン入り）の後始末。いまはトークンを端末に保存しない。
const OLD_SESSION_KEY = 'knowledge-sources.session'
const LAST_EMAIL_KEY = 'knowledge-sources.lastEmail'

/** 前の版の記録を消す。lastEmail がまだ無ければ、記録のメールアドレスを移してから消す。createGoogleAuth より前に呼ぶ */
export function removeOldSession(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): void {
  const raw = storage.getItem(OLD_SESSION_KEY)
  if (raw === null) return
  if (!storage.getItem(LAST_EMAIL_KEY)) {
    try {
      const email = (JSON.parse(raw) as { email?: unknown } | null)?.email
      if (typeof email === 'string' && email) storage.setItem(LAST_EMAIL_KEY, email)
    } catch {
      // 壊れた記録は、移さずに消す
    }
  }
  storage.removeItem(OLD_SESSION_KEY)
}
