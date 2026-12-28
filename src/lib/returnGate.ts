// 画面に戻ってきたときの読み直し。手本は daynote の src/app/returnGate.ts。auth.ts といっしょにコピーして使う。
// パソコンでは見えたまま別のウィンドウへ行き来するので、visibilitychange に加えて window の focus でも受ける。
// 2つが続けて来たり、取り直しの窓が閉じて focus が戻ったりしても、前の読み込みから RETURN_GAP_MS たつまでは何もしない。

export const RETURN_GAP_MS = 60_000

export interface ReturnGate {
  /** 読み込みを始めた（起動・再試行・ログインなど。時刻だけ覚える） */
  mark(now: number): void
  /** 戻ってきた: 読み直してよければ true を返し、時刻を覚える */
  allow(now: number): boolean
}

export function makeReturnGate(gap = RETURN_GAP_MS): ReturnGate {
  let last = -Infinity
  return {
    mark(now) {
      last = now
    },
    allow(now) {
      if (now - last < gap) return false
      last = now
      return true
    },
  }
}

/** 戻ってきたときの1回分: 操作の途中でなく、60秒たっていれば、トークンを確かめて（refresh）から読み直す（reload） */
export async function handleReturn(deps: {
  gate: ReturnGate
  /** 保存・選択・再ログインなど、操作の途中か */
  isBusy: () => boolean
  /** 残りが短ければトークンを取り直す。失敗しても投げないこと */
  refresh: () => Promise<void>
  reload: () => Promise<void>
}): Promise<void> {
  if (deps.isBusy() || !deps.gate.allow(Date.now())) return
  await deps.refresh()
  // 待っている間に保存などが始まっていたら、読み直さない
  if (deps.isBusy()) return
  await deps.reload()
}

/** 戻ってきたことを知らせる。返り値を呼ぶとやめる */
export function watchReturn(onReturn: () => void): () => void {
  const listener = () => {
    if (document.visibilityState === 'visible') onReturn()
  }
  document.addEventListener('visibilitychange', listener)
  window.addEventListener('focus', listener)
  return () => {
    document.removeEventListener('visibilitychange', listener)
    window.removeEventListener('focus', listener)
  }
}
