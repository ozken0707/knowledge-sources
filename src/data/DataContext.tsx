// 画面とデータ層のつなぎ。画面は useData() から repository の操作を呼ぶ
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ConflictDialog } from '../components/ConflictDialog'
import type { PickedDriveItem } from '../lib/googlePicker'
import type { DataFile } from '../lib/types'
import { deleteOperation, OperationError, snapshotForDelete, type DeletedSnapshot, type DeleteTarget } from './operations'
import { AuthError, ConflictError, DataFileError, type Repository } from './repository'

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'error'; message: string }
  /** データファイルが壊れている・新しすぎる。読み取り専用で止め、保存しない（仕様書 4.5） */
  | { kind: 'invalid'; messages: string[] }

interface DataContextValue {
  data: DataFile | null
  loadState: LoadState
  reload: () => Promise<void>
  /**
   * repository の操作を1つ実行する。成功したら一覧に反映する（成功時の表示は出さない。仕様書 v8 5.3）。
   * ログイン切れなら再ログインを待って続け、同じ要素の競合なら本人に選ばせる。失敗は呼び出し側（フォーム）へ投げる
   */
  save: (fn: (repo: Repository) => Promise<DataFile>) => Promise<void>
  notice: string | null
  /** 画面の下に短く知らせる（「コピーしました」など） */
  notify: (text: string) => void
  /** Drive から最新を読み直して返す（書き出し用） */
  fetchLatest: () => Promise<DataFile>
  /**
   * テーマ・トピック・ソースを削除し、画面下部に「削除しました／元に戻す」を5秒出す（v14 5.6）。
   * 確認ダイアログは呼び出し側で出しておく
   */
  remove: (target: DeleteTarget) => Promise<void>
  /** データの読み込み（v14 6章 11）。検査・変換済みの中身でファイル全体を置き換え、画面を読み直す */
  importData: (data: DataFile) => Promise<void>
  /** Google Drive のファイル・フォルダを選ぶ（v14 5.3）。API キーなどが無いときは null（ボタンを出さない） */
  pickDriveItem: (() => Promise<PickedDriveItem | null>) | null
}

const DataContext = createContext<DataContextValue | null>(null)

type PendingConflict = { error: ConflictError; resolve: (choice: 'mine' | 'theirs') => void }

export function DataProvider({
  repository,
  requestLogin,
  pickDriveItem = null,
  children,
}: {
  repository: Repository
  pickDriveItem?: (() => Promise<PickedDriveItem | null>) | null
  /** ログインが切れたとき、本人が再ログインするまで待つ（入力は消さない。仕様書 4.6） */
  requestLogin: () => Promise<void>
  children: ReactNode
}) {
  const [data, setData] = useState<DataFile | null>(null)
  const [loadState, setLoadState] = useState<LoadState>({ kind: 'loading' })
  const [notice, setNotice] = useState<string | null>(null)
  const [conflict, setConflict] = useState<PendingConflict | null>(null)
  const saving = useRef(0)
  const noticeTimer = useRef<number | undefined>(undefined)
  /** 削除の取り消しの知らせ。消えたら取り消せない（ゴミ箱は作らない） */
  const [undo, setUndo] = useState<{ snapshot: DeletedSnapshot; busy: boolean } | null>(null)
  const undoTimer = useRef<number | undefined>(undefined)

  /** ログイン切れなら再ログインを待ってやり直す */
  const withLogin = useCallback(
    async <T,>(task: () => Promise<T>): Promise<T> => {
      for (;;) {
        try {
          return await task()
        } catch (e) {
          if (!(e instanceof AuthError)) throw e
          await requestLogin()
        }
      }
    },
    [requestLogin],
  )

  const reload = useCallback(async () => {
    try {
      const d = await withLogin(() => repository.loadAll())
      setData(d)
      setLoadState({ kind: 'ready' })
    } catch (e) {
      if (e instanceof DataFileError) setLoadState({ kind: 'invalid', messages: e.messages })
      else setLoadState({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
    }
  }, [repository, withLogin])

  useEffect(() => {
    void reload()
  }, [reload])

  // 画面がフォーカスを取り戻したら再読み込みして表示を最新にする（仕様書 4.3）。保存中は待つ
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && saving.current === 0) void reload()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [reload])

  const fetchLatest = useCallback(async () => {
    const d = await withLogin(() => repository.loadAll())
    setData(d)
    return d
  }, [repository, withLogin])

  const showNotice = useCallback((text: string) => {
    setNotice(text)
    window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2000)
  }, [])

  const save = useCallback(
    async (fn: (repo: Repository) => Promise<DataFile>) => {
      saving.current++
      try {
        let d: DataFile
        try {
          d = await withLogin(() => fn(repository))
        } catch (e) {
          if (e instanceof DataFileError) {
            setLoadState({ kind: 'invalid', messages: e.messages })
            throw e
          }
          if (!(e instanceof ConflictError)) throw e
          // 相手が同じ要素を変更していた: どちらを残すか本人に選ばせる（仕様書 4.3）
          const choice = await new Promise<'mine' | 'theirs'>((resolve) => setConflict({ error: e, resolve }))
          setConflict(null)
          if (choice === 'mine' && e.keepMine) {
            const keepMine = e.keepMine
            d = await withLogin(keepMine)
          } else {
            setData(await e.keepTheirs())
            showNotice('ほかの画面の変更を残しました')
            throw new OperationError('ほかの画面の変更を残したため、この変更は保存していません。必要なら入力し直してください')
          }
        }
        setData(d)
      } finally {
        saving.current--
      }
    },
    [repository, withLogin, showNotice],
  )

  const UNDO_MS = 5000
  const remove = useCallback(
    async (target: DeleteTarget) => {
      // 消える要素は、削除の直前の表示中のデータから控える
      const snapshot = data ? snapshotForDelete(data, target) : null
      const op = deleteOperation(target)
      await save((repo) =>
        op.type === 'deleteTheme' ? repo.deleteTheme(op.id) : op.type === 'deleteTopic' ? repo.deleteTopic(op.id) : repo.deleteSource(target.id),
      )
      if (!snapshot) return
      window.clearTimeout(undoTimer.current)
      setNotice(null)
      setUndo({ snapshot, busy: false })
      undoTimer.current = window.setTimeout(() => setUndo(null), UNDO_MS)
    },
    [data, save],
  )

  const runUndo = async () => {
    if (!undo || undo.busy) return
    window.clearTimeout(undoTimer.current)
    setUndo({ ...undo, busy: true })
    try {
      await save((repo) => repo.restoreDeleted(undo.snapshot))
      setUndo(null)
    } catch (e) {
      setUndo(null)
      showNotice(`元に戻せませんでした（${e instanceof Error ? e.message : String(e)}）`)
    }
  }

  const importData = useCallback(
    async (next: DataFile) => {
      await save((repo) => repo.replaceAll(next))
      await reload()
    },
    [save, reload],
  )

  return (
    <DataContext.Provider
      value={{ data, loadState, reload, save, notice, notify: showNotice, fetchLatest, remove, importData, pickDriveItem }}
    >
      {children}
      {undo && (
        <div className="undo-toast" role="status">
          <span>{undo.busy ? '元に戻しています…' : '削除しました'}</span>
          {!undo.busy && (
            <button type="button" className="undo-button" onClick={() => void runUndo()}>
              元に戻す
            </button>
          )}
        </div>
      )}
      {conflict && (
        <ConflictDialog
          message={conflict.error.message}
          canKeepMine={!!conflict.error.keepMine}
          onChoose={conflict.resolve}
        />
      )}
    </DataContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useData(): DataContextValue {
  const v = useContext(DataContext)
  if (!v) throw new Error('DataProvider の外で useData が呼ばれました')
  return v
}

/** 画面で使う data（読み込み済みが前提の場所で使う） */
// eslint-disable-next-line react-refresh/only-export-components
export function useLoadedData(): DataFile {
  const { data } = useData()
  if (!data) throw new Error('データが読み込まれていません')
  return data
}
