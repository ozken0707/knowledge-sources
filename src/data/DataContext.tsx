// 画面とデータ層のつなぎ。画面は useData() から repository の操作を呼ぶ
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { DataFile } from '../lib/types'
import type { Repository } from './repository'

type LoadState = { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: string }

interface DataContextValue {
  data: DataFile | null
  loadState: LoadState
  reload: () => Promise<void>
  /** repository の操作を1つ実行する。成功したら一覧に反映し「保存しました」を出す。失敗は呼び出し側へ投げる */
  save: (fn: (repo: Repository) => Promise<DataFile>) => Promise<void>
  notice: string | null
}

const DataContext = createContext<DataContextValue | null>(null)

export function DataProvider({ repository, children }: { repository: Repository; children: ReactNode }) {
  const [data, setData] = useState<DataFile | null>(null)
  const [loadState, setLoadState] = useState<LoadState>({ kind: 'loading' })
  const [notice, setNotice] = useState<string | null>(null)
  const saving = useRef(0)
  const noticeTimer = useRef<number | undefined>(undefined)

  const reload = useCallback(async () => {
    try {
      const d = await repository.loadAll()
      setData(d)
      setLoadState({ kind: 'ready' })
    } catch (e) {
      setLoadState({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
    }
  }, [repository])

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

  const save = useCallback(
    async (fn: (repo: Repository) => Promise<DataFile>) => {
      saving.current++
      try {
        const d = await fn(repository)
        setData(d)
        setNotice('保存しました')
        window.clearTimeout(noticeTimer.current)
        noticeTimer.current = window.setTimeout(() => setNotice(null), 2000)
      } finally {
        saving.current--
      }
    },
    [repository],
  )

  return <DataContext.Provider value={{ data, loadState, reload, save, notice }}>{children}</DataContext.Provider>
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
