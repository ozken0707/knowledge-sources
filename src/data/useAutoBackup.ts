// 自動バックアップ（v45。Muse の仕様書 v20 23章）を画面につなぐ。
// 渡されるのは読み込み済みのデータを返す関数だけで、repository は受け取らない（Drive と通信せず、Drive に書き込まない。23.3）
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  restoreBackup,
  runBackup,
  stopBackup,
  toFailure,
  type BackupDeps,
  type BackupFailure,
  type BackupRecord,
  type BackupResult,
} from '../lib/autoBackup'
import { backupLock, backupSupportedHere, createBackupStore, pickBackupFolder } from '../lib/autoBackupBrowser'
import { tokyoDate } from '../lib/exportJson'
import type { DataFile } from '../lib/types'

export interface AutoBackup {
  /** 保存先のフォルダ・最後に保存した日・保存できていない理由。まだフォルダを選んでいなければ null */
  record: BackupRecord | null
  dialogOpen: boolean
  setDialogOpen: (open: boolean) => void
  /** フォルダを選び、すぐに1回保存する。選ばずに閉じたら null。ボタンを押したときにだけ呼ぶ */
  choose: () => Promise<BackupResult | null>
  /** 許可が切れていれば求めてから、もう一度保存する。ボタンを押したときにだけ呼ぶ */
  retry: () => Promise<BackupResult | null>
  /** 保存している最中か（裏の保存も含む。この間は止められない） */
  saving: boolean
  /** 止めてダイアログを閉じ、「元に戻す」を5秒出す（v46）。消すのは端末の記録だけ。記録を消せなければ投げる */
  stop: () => Promise<void>
}

interface Notify {
  info: (text: string) => void
  error: (text: string, action: { label: string; run: () => void }) => void
  /** 「元に戻す」のある知らせ（5秒・残り時間の帯つき） */
  undo: (text: string, run: () => void) => void
  /** 「元に戻す」が消えるのを待っている知らせを取り消す */
  cancelWaiting: () => void
}

export const NO_DATA_TEXT = 'データを読み込めていないか、データファイルに問題があるため、バックアップを保存できません'

/** 読み込んだ画面が描かれてから（0.5秒おいて）、手が空いたときに動かす。返り値は取り消し */
const whenIdle = (run: () => void): (() => void) => {
  let idle = 0
  const timer = window.setTimeout(() => {
    idle = requestIdleCallback(run, { timeout: 3000 })
  }, 500)
  return () => {
    window.clearTimeout(timer)
    cancelIdleCallback(idle)
  }
}

/** 返り値の autoBackup は、出さない端末（スマホ・API の無いブラウザ）では null */
export function useAutoBackup(account: string, getData: () => DataFile | null, notify: Notify) {
  const enabled = useMemo(() => account !== '' && backupSupportedHere(), [account])
  const store = useMemo(() => createBackupStore(account), [account])
  const [record, setRecord] = useState<BackupRecord | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [saving, setSaving] = useState(0)
  const live = useRef({ getData, notify })
  // 同じ理由の知らせは、開いている間は1日1回だけ（画面に戻るたびに出さない。メニューの「保存できていません」は残る）
  const notified = useRef('')
  const cancelIdle = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    store.get().then(
      (r) => !cancelled && setRecord(r),
      () => undefined, // 読めないときは、保存を試みたとき（auto）に知らせる
    )
    return () => {
      cancelled = true
      cancelIdle.current?.()
    }
  }, [enabled, store])

  const run = useCallback(
    async (force: boolean) => {
      const deps: BackupDeps = { store, getData: () => live.current.getData(), now: () => new Date(), lock: backupLock }
      setSaving((n) => n + 1)
      const result = await runBackup(deps, { force }).finally(() => setSaving((n) => n - 1))
      setRecord(result.record)
      if (result.kind === 'saved') {
        notified.current = ''
        if (result.cleanupFailed) live.current.notify.info('バックアップは保存しましたが、古い控えを消せませんでした')
      }
      return result
    },
    [store],
  )

  const retry = useCallback(async () => {
    // 許可を求められるのは、ボタンを押した直後だけ。ほかの処理を待つ前に求める
    if (record) await record.folder.requestPermission({ mode: 'readwrite' }).catch(() => undefined)
    return run(true)
  }, [record, run])

  const choose = useCallback(async () => {
    // データが使えないうちは、選んだ直後の保存ができないのでフォルダも変えない
    if (!live.current.getData()) return { kind: 'skipped', why: 'noData', record } as const
    const folder = await pickBackupFolder()
    if (!folder) return null
    await backupLock(() => store.set({ folder, lastSavedAt: null, failure: null }))
    return run(true)
  }, [record, run, store])

  /** 失敗の知らせ。許可切れは「許可する」、フォルダが無いときは「設定を開く」、ほかは「再試行」 */
  const showFailure = (failure: BackupFailure) => {
    const text = `バックアップを保存できませんでした（${failure.message}）`
    if (failure.reason === 'notFound') return live.current.notify.error(text, { label: '設定を開く', run: () => setDialogOpen(true) })
    live.current.notify.error(text, {
      label: failure.reason === 'permission' ? '許可する' : '再試行',
      run: () => {
        retryRef.current().then(
          (r) => {
            if (r.kind === 'saved' && !r.cleanupFailed) live.current.notify.info('バックアップを保存しました')
            else if (r.kind === 'failed') showFailure(r.failure)
            else if (r.kind === 'skipped' && r.why === 'noData') live.current.notify.info(NO_DATA_TEXT)
          },
          (e) => showFailure(toFailure(e)),
        )
      },
    })
  }
  const retryRef = useRef(retry)

  const restore = async (before: BackupRecord) => {
    try {
      const restored = await restoreBackup({ store, lock: backupLock }, before)
      if (restored) setRecord(before)
      else live.current.notify.info('保存先を選び直しているため、元に戻しませんでした')
    } catch (e) {
      live.current.notify.error(`元に戻せませんでした（${toFailure(e).message}）`, { label: '再試行', run: () => void restore(before) })
    }
  }

  const stop = async () => {
    const before = await stopBackup({ store, lock: backupLock })
    // 止める前に起きた失敗の知らせを、あとから出さない（出ている知らせは下の知らせで置き換わる）
    live.current.notify.cancelWaiting()
    setRecord(null)
    setDialogOpen(false)
    if (before) live.current.notify.undo('自動バックアップを止めました（保存した控えは残っています）', () => void restore(before))
  }

  const auto = async () => {
    let failure: BackupFailure
    try {
      const result = await run(false)
      if (result.kind !== 'failed') return
      failure = result.failure
    } catch (e) {
      // 端末の記録（IndexedDB）を読めないなど。画面は普通に使える
      failure = { reason: 'other', message: toFailure(e).message }
    }
    const key = `${tokyoDate(new Date())} ${failure.message}`
    if (notified.current === key) return
    notified.current = key
    showFailure(failure)
  }
  const autoRef = useRef(auto)
  // いつも最新の関数を使う（裏の処理やあとで押すボタンから呼ぶため）
  useEffect(() => {
    live.current = { getData, notify }
    retryRef.current = retry
    autoRef.current = auto
  })

  /** データを読み込めたあとに呼ぶ。待たせない（すぐ戻る。投げない） */
  const afterLoad = useCallback(() => {
    if (!enabled) return
    cancelIdle.current?.()
    cancelIdle.current = whenIdle(() => void autoRef.current())
  }, [enabled])

  const autoBackup: AutoBackup | null = enabled ? { record, dialogOpen, setDialogOpen, choose, retry, saving: saving > 0, stop } : null
  return { autoBackup, afterLoad }
}
