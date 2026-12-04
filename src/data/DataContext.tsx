// 画面とデータ層のつなぎ。画面は useData() から repository の操作を呼ぶ
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ConflictDialog } from '../components/ConflictDialog'
import type { DataFile } from '../lib/types'
import { OperationError } from './operations'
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
}

const DataContext = createContext<DataContextValue | null>(null)

type PendingConflict = { error: ConflictError; resolve: (choice: 'mine' | 'theirs') => void }

export function DataProvider({
  repository,
  requestLogin,
  children,
}: {
  repository: Repository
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

  return (
    <DataContext.Provider value={{ data, loadState, reload, save, notice, notify: showNotice, fetchLatest }}>
      {children}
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
