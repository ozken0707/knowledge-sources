// 画面とデータ層のつなぎ。画面は useData() から repository の操作を呼ぶ
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ConflictDialog } from '../components/ConflictDialog'
import type { PickedDriveItem } from '../lib/googlePicker'
import { handleReturn, makeReturnGate, watchReturn } from '../lib/returnGate'
import { shouldShowToast, TOAST_MS, type ToastKind } from '../lib/toast'
import toastCheck from '../assets/icons/toast-check.svg'
import toastWarning from '../assets/icons/toast-warning.svg'
import type { DataFile, SourceTopic, Topic } from '../lib/types'
import { changedIds, linkKey } from './changes'
import { deleteOperation, GONE, OperationError, snapshotForDelete, type DeletedSnapshot, type DeleteTarget } from './operations'
import { AuthError, ConflictError, DataFileError, type Repository } from './repository'
import { useAutoBackup, type AutoBackup } from './useAutoBackup'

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
   * ログイン切れなら再ログインを待って続け、同じ要素の競合なら本人に選ばせる。失敗は呼び出し側（フォーム）へ投げる。
   * 保存後のデータを返す（フォームの中で作ったテーマ・トピックの id を知るため。v35 18.1）
   */
  save: (fn: (repo: Repository) => Promise<DataFile>, options?: { flash?: boolean }) => Promise<DataFile>
  /** 画面の下に短く知らせる（2秒。v22 で画面下の通知にまとめた） */
  notify: (text: string) => void
  /** 行き先をコピーしたことを画面下に知らせる（1.5 秒。取り消しの通知が出ている間は出さない。v22） */
  notifyCopy: (destination: string) => void
  /**
   * 一覧で変えるもの（状態の変更）を保存する（v22 5.8）。保存が 300ms を超えたら行を薄くし（isPending）、
   * 失敗したら画面下の通知で知らせて「再試行」を出す。値は保存できたときだけ変わる（失敗すれば元のまま）
   */
  saveListChange: (id: string, fn: (repo: Repository) => Promise<DataFile>) => Promise<void>
  /** 一覧で変えたもの（状態の変更・削除）を保存している最中か */
  isPending: (id: string) => boolean
  /** 変わった行を光らせるための登録（ref に渡す）。同じ id の行が複数あってもよい */
  rowRef: (id: string) => (el: HTMLElement | null) => (() => void) | void
  /** Drive から最新を読み直して返す（書き出し用） */
  fetchLatest: () => Promise<DataFile>
  /**
   * テーマ・トピック・ソースを削除し、画面下部に「削除しました／元に戻す」を5秒出す（v14 5.6）。
   * 確認ダイアログは呼び出し側で出しておき、押したらすぐ閉じてよい（v22: 保存中は行を薄くし、失敗は画面下の通知で知らせる。投げない）
   */
  remove: (target: DeleteTarget) => Promise<void>
  /** データの読み込み（v14 6章 11）。検査・変換済みの中身でファイル全体を置き換え、画面を読み直す */
  importData: (data: DataFile) => Promise<void>
  /**
   * 所属を足して保存する（v30。既存のソースから追加 15.1・同じ行き先のソースを追加 15.4）。追加された行は光る。
   * 失敗は呼び出し側（モーダル・フォーム）へ投げる
   */
  addLinks: (links: SourceTopic[]) => Promise<void>
  /**
   * 未所属のソースをトピックに入れる（v30 15.3）。成功したら「（トピック名）に入れました／元に戻す」を5秒。
   * 元に戻すと、入れた所属だけを外す。失敗は呼び出し側（モーダル）へ投げる
   */
  linkTopics: (sourceId: string, topicIds: string[]) => Promise<void>
  /**
   * ソースをトピックから外す（v30 15.2）。確認は出さず、その場で保存して「（トピック名）から外しました／元に戻す」を5秒。
   * 元に戻すと、外した所属1件だけを付け直す（削除の取り消しとは別の処理。ほかの変更には触れない）。失敗は画面下の通知
   */
  unlink: (sourceId: string, topic: Topic) => Promise<void>
  /** Google Drive のファイル・フォルダを選ぶ（v14 5.3）。API キーなどが無いときは null（ボタンを出さない） */
  pickDriveItem: (() => Promise<PickedDriveItem | null>) | null
  /** Mac のフォルダへの自動バックアップ（v45）。使えない端末（スマホなど）では null（メニューに項目を出さない） */
  autoBackup: AutoBackup | null
}

const DataContext = createContext<DataContextValue | null>(null)

type PendingConflict = { error: ConflictError; resolve: (choice: 'mine' | 'theirs') => void }

/** 画面下の通知（v22。1つだけ出し、新しい通知で置き換える） */
interface Toast {
  id: number
  kind: ToastKind
  text: ReactNode
  action?: { label: string; run: () => void }
}

/** 保存の失敗の理由を短く（通信の失敗などは「通信を確認」） */
function failureReason(e: unknown): string {
  return e instanceof OperationError ? e.message : '通信を確認'
}

/** 保存の失敗を、画面下の通知の文にする（例: 保存できませんでした（通信を確認）） */
const failureText = (e: unknown) => `保存できませんでした（${failureReason(e)}）`

const isFullyVisible = (el: HTMLElement) => {
  const r = el.getBoundingClientRect()
  return r.top >= 0 && r.bottom <= window.innerHeight
}

/** 行を光らせる（地の #FFF0B8 が 1600ms で消える。CSS の .row-flash） */
function flashElement(el: HTMLElement) {
  el.classList.remove('row-flash')
  void el.offsetWidth // 続けて光らせるときも、はじめから動かす
  el.classList.add('row-flash')
  const done = (e: AnimationEvent) => {
    if (e.target !== el) return
    el.classList.remove('row-flash')
    el.removeEventListener('animationend', done)
  }
  el.addEventListener('animationend', done)
}

export function DataProvider({
  repository,
  requestLogin,
  refreshLogin,
  pickDriveItem: pick = null,
  account,
  children,
}: {
  repository: Repository
  pickDriveItem?: (() => Promise<PickedDriveItem | null>) | null
  /** ログイン中のメールアドレス（自動バックアップの設定をアカウントごとに分ける） */
  account: string
  /** ログインが切れたとき、本人が再ログインするまで待つ（入力は消さない。仕様書 4.6） */
  requestLogin: () => Promise<void>
  /** 画面に戻ってきたとき、トークンの残りが短ければ取り直す。失敗しても投げない */
  refreshLogin?: () => Promise<void>
  children: ReactNode
}) {
  const [data, setData] = useState<DataFile | null>(null)
  const [loadState, setLoadState] = useState<LoadState>({ kind: 'loading' })
  const dataRef = useRef<DataFile | null>(null)
  dataRef.current = data
  const [conflict, setConflict] = useState<PendingConflict | null>(null)
  const saving = useRef(0)
  // 再ログインの画面・Google Drive の選択画面を開いている数。この間に戻ってきても、取り直し・読み直しをしない
  const waiting = useRef(0)
  const [gate] = useState(() => makeReturnGate())
  // 表示中にデータファイルの異常が分かった（読み直し・保存のとき）。保存を止める理由。読み直せたら消す（急ぎ4点 1・仕様書 4.5）
  const invalidRef = useRef<string[] | null>(null)
  // 読み込みの失敗を画面下の通知で知らせるため（showToast は reload より後で定義する）
  const afterLoadRef = useRef<() => void>(() => {})
  const showToastRef = useRef<((t: Omit<Toast, 'id'>) => void) | null>(null)
  // 画面下の通知。消えるときは leaving に移してフェードで消す（150ms）
  const [toast, setToast] = useState<Toast | null>(null)
  const [leaving, setLeaving] = useState<Toast | null>(null)
  const toastRef = useRef<Toast | null>(null)
  const toastSeq = useRef(0)
  const toastTimer = useRef<number | undefined>(undefined)
  const leavingTimer = useRef<number | undefined>(undefined)
  // 残りの表示時間（ms。null は自動では消さない）と、数えはじめた時刻（止めている間は null）
  const toastLeft = useRef<number | null>(null)
  const pauses = useRef(new Set<string>())
  const toastStart = useRef<number | null>(null)
  // 一覧で変えたもの（状態の変更・削除）の保存中の id
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set())
  // 変わった行（光らせる）。行の要素は rowRef で登録される
  const rows = useRef(new Map<string, Set<HTMLElement>>())
  const [flash, setFlash] = useState<{ ids: string[]; n: number } | null>(null)

  /** ログイン切れなら再ログインを待ってやり直す */
  const withLogin = useCallback(
    async <T,>(task: () => Promise<T>): Promise<T> => {
      for (;;) {
        try {
          return await task()
        } catch (e) {
          if (!(e instanceof AuthError)) throw e
          waiting.current++
          try {
            await requestLogin()
          } finally {
            waiting.current--
          }
          // ログインの窓が閉じて focus が戻っても、読み込みを重ねない
          gate.mark(Date.now())
        }
      }
    },
    [requestLogin, gate],
  )

  /**
   * 読み込み直す。まだ何も表示していない（最初の読み込み）ときの失敗は、全画面で理由と再試行を出す（仕様書 3.1・4.5）。
   * すでに表示しているときの失敗（画面に戻ったときの読み直しなど）は、画面とフォームの入力をそのまま残し、画面下の通知で知らせる（急ぎ4点 1）。
   * データファイルの異常なら、保存も止める（invalid。消えた入力を守るため全画面にはしない）
   */
  const reload = useCallback(async () => {
    gate.mark(Date.now())
    try {
      const d = await withLogin(() => repository.loadAll())
      invalidRef.current = null
      setData(d)
      setLoadState({ kind: 'ready' })
      // 画面が出たあと・画面に戻って読み直したあとに、裏で自動バックアップ（待たない。v45）
      afterLoadRef.current()
    } catch (e) {
      if (dataRef.current) {
        if (e instanceof DataFileError) invalidRef.current = e.messages
        showToastRef.current?.({
          kind: 'error',
          text:
            e instanceof DataFileError
              ? `データファイルに問題があるため、保存を止めています（${e.messages.join(' / ')}）`
              : `最新を読み込めませんでした（${e instanceof Error ? e.message : String(e)}）`,
          action: { label: '再試行', run: () => void reloadRef.current?.() },
        })
        return
      }
      if (e instanceof DataFileError) setLoadState({ kind: 'invalid', messages: e.messages })
      else setLoadState({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
    }
  }, [repository, withLogin, gate])
  const reloadRef = useRef(reload)
  reloadRef.current = reload

  useEffect(() => {
    void reload()
  }, [reload])

  // 画面に戻ってきたら、トークンの残りを確かめてから読み直して表示を最新にする（仕様書 4.3）。
  // 前の読み込みから60秒たっていないとき・操作の途中（保存・再ログイン・選択）は何もしない
  useEffect(
    () =>
      watchReturn(
        () =>
          void handleReturn({
            gate,
            isBusy: () => saving.current > 0 || waiting.current > 0,
            refresh: async () => refreshLogin?.(),
            reload,
          }),
      ),
    [reload, refreshLogin, gate],
  )

  const pickDriveItem = pick
    ? async () => {
        waiting.current++
        try {
          return await pick()
        } finally {
          waiting.current--
          // 選択画面が閉じて focus が戻っても、選んだ直後に取り直しの窓を開かない
          gate.mark(Date.now())
        }
      }
    : null

  const fetchLatest = useCallback(async () => {
    const d = await withLogin(() => repository.loadAll())
    setData(d)
    return d
  }, [repository, withLogin])

  /** 通知を出す（いま出ている通知は置き換える）。ms が null なら自動では消さない */
  const showToast = useCallback((t: Omit<Toast, 'id'>, ms: number | null = TOAST_MS[t.kind]) => {
    if (!shouldShowToast(toastRef.current?.kind ?? null, t.kind)) return
    window.clearTimeout(toastTimer.current)
    window.clearTimeout(leavingTimer.current)
    setLeaving(null)
    const next = { ...t, id: ++toastSeq.current }
    toastRef.current = next
    setToast(next)
    toastLeft.current = ms
    toastStart.current = Date.now()
    // 前の知らせのボタンのフォーカスは、置き換わった知らせには持ち越さない（マウスはそのまま乗っていれば次の mouseleave で外れる）
    pauses.current.delete('focus')
    if (ms !== null) toastTimer.current = window.setTimeout(() => hideToast(next.id), ms)
    // hideToast は下で定義（同じ描画の中で使うだけ）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** 通知を消す（フェードで消える。別の通知に置き換わっていたら何もしない） */
  const hideToast = (id: number) => {
    const cur = toastRef.current
    if (!cur || cur.id !== id) return
    toastRef.current = null
    setToast(null)
    setLeaving(cur)
    window.clearTimeout(leavingTimer.current)
    leavingTimer.current = window.setTimeout(() => setLeaving(null), 200)
  }

  showToastRef.current = showToast

  /*
   * マウスを乗せている間と、「元に戻す」にフォーカスがある間は残り時間を止める（v39 単位11・v40。Muse の仕様書 v17 20.2・12.5）。
   * 乗せた・フォーカスした両方が外れたときだけ再開する（pauses に止めている理由を持つ）。
   * 帯（CSS の .toast-bar）も同じ間だけ止まる
   */
  const pauseToast = (why: string) => {
    pauses.current.add(why)
    const cur = toastRef.current
    if (!cur || toastLeft.current === null || toastStart.current === null) return
    window.clearTimeout(toastTimer.current)
    toastLeft.current = Math.max(0, toastLeft.current - (Date.now() - toastStart.current))
    toastStart.current = null
  }
  const resumeToast = (why: string) => {
    pauses.current.delete(why)
    if (pauses.current.size > 0) return
    const cur = toastRef.current
    if (!cur || toastLeft.current === null || toastStart.current !== null) return
    toastStart.current = Date.now()
    toastTimer.current = window.setTimeout(() => hideToast(cur.id), toastLeft.current)
  }
  const showNotice = useCallback((text: string) => showToast({ kind: 'info', text }), [showToast])

  // 自動バックアップの知らせは裏から出るので、「元に戻す」が出ている間は待つ（取り消しの機会を奪わない）
  const waitingToast = useRef<number | undefined>(undefined)
  const showWhenFree = (t: Omit<Toast, 'id'>) => {
    window.clearTimeout(waitingToast.current)
    if (toastRef.current?.kind === 'undo') waitingToast.current = window.setTimeout(() => showWhenFree(t), 500)
    else showToast(t)
  }
  useEffect(() => () => window.clearTimeout(waitingToast.current), [])
  // 渡すのは読み込み済みのデータだけ。データファイルに異常がある間は渡さない（控えを作らず、古い控えも消さない。仕様書 4.5）
  const { autoBackup, afterLoad } = useAutoBackup(account, () => (invalidRef.current ? null : dataRef.current), {
    info: (text) => showWhenFree({ kind: 'info', text }),
    error: (text, action) => showWhenFree({ kind: 'error', text, action }),
    undo: (text, run) => showToast({ kind: 'undo', text, action: { label: '元に戻す', run } }),
    cancelWaiting: () => window.clearTimeout(waitingToast.current),
  })
  afterLoadRef.current = afterLoad

  const notifyCopy = useCallback(
    (destination: string) =>
      showToast({
        kind: 'copy',
        // 行き先が長ければ省略記号で切る（CSS の .toast-clip）
        text: (
          <>
            『<span className="toast-clip">{destination}</span>』をコピーしました
          </>
        ),
      }),
    [showToast],
  )

  // 変わった行を光らせる。画面外なら、その行まで滑らかにスクロールしてから（v22 5.8）
  useEffect(() => {
    if (!flash) return
    const els = flash.ids
      .flatMap((id) => [...(rows.current.get(id) ?? [])])
      .filter((el) => el.isConnected)
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    if (els.length === 0) return
    if (els.some(isFullyVisible)) {
      els.forEach(flashElement)
      return
    }
    // スクロールの動きは CSS の --scroll-behavior（「動きを減らす」設定では auto）
    const behavior = getComputedStyle(document.documentElement).getPropertyValue('--scroll-behavior').trim() === 'smooth' ? 'smooth' : 'auto'
    const target = els[0]
    target.scrollIntoView({ block: 'nearest', behavior })
    let done = false
    const go = () => {
      if (done) return
      done = true
      observer.disconnect()
      window.clearTimeout(fallback)
      els.forEach(flashElement)
    }
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.intersectionRatio > 0.99) && go(), { threshold: 1 })
    observer.observe(target)
    const fallback = window.setTimeout(go, 1200)
    return () => {
      observer.disconnect()
      window.clearTimeout(fallback)
    }
  }, [flash])

  const rowRef = useCallback(
    (id: string) => (el: HTMLElement | null) => {
      if (!el) return
      const set = rows.current.get(id) ?? new Set<HTMLElement>()
      set.add(el)
      rows.current.set(id, set)
      return () => {
        set.delete(el)
        if (set.size === 0) rows.current.delete(id)
      }
    },
    [],
  )

  const save = useCallback(
    async (fn: (repo: Repository) => Promise<DataFile>, options?: { flash?: boolean }) => {
      saving.current++
      try {
        // データファイルの異常が分かっている間は保存しない（仕様書 4.5）。フォームは入力を残したまま理由を出す（急ぎ4点 1）
        if (invalidRef.current) {
          throw new OperationError(`データファイルに問題があるため、保存を止めています（${invalidRef.current.join(' / ')}）`)
        }
        let d: DataFile
        try {
          d = await withLogin(() => fn(repository))
        } catch (e) {
          if (e instanceof DataFileError) {
            // 全画面のエラーに切り替えると、開いているフォームの入力が消える。保存を止めて、理由は呼び出し側（フォーム・通知）に出す
            invalidRef.current = e.messages
            throw new OperationError(`データファイルに問題があるため、保存を止めています（${e.messages.join(' / ')}）`)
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
        // 保存できたら、変わった行を光らせる（追加・編集・状態の変更・取り消しで戻った行。v22）
        const ids = options?.flash === false ? [] : changedIds(dataRef.current, d)
        setData(d)
        if (ids.length > 0) setFlash((f) => ({ ids, n: (f?.n ?? 0) + 1 }))
        return d
      } finally {
        saving.current--
      }
    },
    [repository, withLogin, showNotice],
  )

  const markPending = (id: string, on: boolean) =>
    setPending((cur) => {
      const next = new Set(cur)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  const saveListChange = useCallback(
    async (id: string, fn: (repo: Repository) => Promise<DataFile>) => {
      markPending(id, true)
      try {
        await save(fn)
      } catch (e) {
        showToast({ kind: 'error', text: failureText(e), action: { label: '再試行', run: () => void saveListChange(id, fn) } })
      } finally {
        markPending(id, false)
      }
    },
    [save, showToast],
  )

  /** 削除の取り消し。押したら「元に戻しています…」にして、戻せたら通知を消す（戻った行は光る） */
  const runUndo = useCallback(
    async (snapshot: DeletedSnapshot) => {
      const t = showToastAndGet({ kind: 'undo', text: '元に戻しています…' }, null)
      try {
        await save((repo) => repo.restoreDeleted(snapshot))
        if (t) hideToast(t)
      } catch (e) {
        showToast({ kind: 'error', text: `元に戻せませんでした（${failureReason(e)}）`, action: { label: '再試行', run: () => void runUndo(snapshot) } })
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [save, showToast],
  )

  /** showToast と同じだが、出した通知の id を返す（取り消しの処理中の通知を、あとで消すため） */
  const showToastAndGet = (t: Omit<Toast, 'id'>, ms: number | null) => {
    showToast(t, ms)
    return toastRef.current?.id ?? null
  }

  const remove = useCallback(
    async (target: DeleteTarget) => {
      // 消える要素は、削除の直前の表示中のデータから控える
      const snapshot = dataRef.current ? snapshotForDelete(dataRef.current, target) : null
      const op = deleteOperation(target)
      markPending(target.id, true)
      try {
        await save((repo) =>
          op.type === 'deleteTheme' ? repo.deleteTheme(op.id) : op.type === 'deleteTopic' ? repo.deleteTopic(op.id) : repo.deleteSource(target.id),
        )
      } catch (e) {
        showToast({ kind: 'error', text: failureText(e), action: { label: '再試行', run: () => void remove(target) } })
        return
      } finally {
        markPending(target.id, false)
      }
      if (!snapshot) return
      showToast({ kind: 'undo', text: '削除しました', action: { label: '元に戻す', run: () => void runUndo(snapshot) } })
    },
    [save, showToast, runUndo],
  )

  /**
   * 所属の付け外しの取り消し（v30 15.2・15.3）。削除の取り消し（runUndo。データの控えを書き戻す）とは別に、
   * 所属だけを付け直す・外す。付け直す時点でソースかトピックが消えていたら、何もせず「元に戻せませんでした（すでに削除されています）」
   */
  const runLinkUndo = useCallback(
    async (undo: { add: SourceTopic[] } | { remove: SourceTopic[] }) => {
      const t = showToastAndGet({ kind: 'undo', text: '元に戻しています…' }, null)
      try {
        await save((repo) => ('add' in undo ? repo.addLinks(undo.add, { undo: true }) : repo.removeLinks(undo.remove)))
        if (t) hideToast(t)
      } catch (e) {
        const gone = e instanceof OperationError && e.field === GONE
        showToast({
          kind: 'error',
          text: `元に戻せませんでした（${failureReason(e)}）`,
          action: gone ? undefined : { label: '再試行', run: () => void runLinkUndo(undo) },
        })
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [save, showToast],
  )

  const addLinks = useCallback(async (links: SourceTopic[]) => void (await save((repo) => repo.addLinks(links))), [save])

  const linkTopics = useCallback(
    async (sourceId: string, topicIds: string[]) => {
      const before = dataRef.current
      // 元に戻すときに外すのは、今回新しく入れた所属だけ
      const added = topicIds
        .filter((topicId) => !before?.sourceTopics.some((st) => st.sourceId === sourceId && st.topicId === topicId))
        .map((topicId) => ({ sourceId, topicId }))
      await save((repo) => repo.addLinks(topicIds.map((topicId) => ({ sourceId, topicId }))))
      const name = before?.topics.find((t) => t.id === topicIds[0])?.name ?? ''
      showToast({
        kind: 'undo',
        text: topicIds.length === 1 ? `「${name}」に入れました` : `${topicIds.length}つのトピックに入れました`,
        action: { label: '元に戻す', run: () => void runLinkUndo({ remove: added }) },
      })
    },
    [save, showToast, runLinkUndo],
  )

  const unlink = useCallback(
    async (sourceId: string, topic: Topic) => {
      const link = { sourceId, topicId: topic.id }
      // 保存中の印は所属（ソース × トピック）の鍵に付ける。ソースの id に付けると、同じソースのほかのトピックの行まで薄くなる（v32）
      const key = linkKey(sourceId, topic.id)
      markPending(key, true)
      try {
        await save((repo) => repo.removeLinks([link]))
      } catch (e) {
        showToast({ kind: 'error', text: failureText(e), action: { label: '再試行', run: () => void unlink(sourceId, topic) } })
        return
      } finally {
        markPending(key, false)
      }
      showToast({ kind: 'undo', text: `「${topic.name}」から外しました`, action: { label: '元に戻す', run: () => void runLinkUndo({ add: [link] }) } })
    },
    [save, showToast, runLinkUndo],
  )

  const importData = useCallback(
    async (next: DataFile) => {
      await save((repo) => repo.replaceAll(next), { flash: false })
      await reload()
    },
    [save, reload],
  )

  return (
    <DataContext.Provider
      value={{
        data,
        loadState,
        reload,
        save,
        notify: showNotice,
        notifyCopy,
        saveListChange,
        isPending: (id) => pending.has(id),
        rowRef,
        fetchLatest,
        remove,
        importData,
        addLinks,
        linkTopics,
        unlink,
        pickDriveItem,
        autoBackup,
      }}
    >
      {children}
      {/* 画面下の通知（v22）: 下から 8px＋フェードで出て（180ms）、フェードで消える（150ms）。読み上げは status、失敗は alert */}
      {/* 置き換わったら作り直して、新しい通知の出る動きをはじめから */}
      {(toast ?? leaving) && (
        <ToastView
          key={(toast ?? leaving)!.id}
          toast={(toast ?? leaving)!}
          leaving={!toast}
          duration={toastLeft.current}
          onAction={() => toast && hideToast(toast.id)}
          onPause={pauseToast}
          onResume={resumeToast}
        />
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

function ToastView({
  toast,
  leaving,
  duration,
  onAction,
  onPause,
  onResume,
}: {
  toast: Toast
  leaving: boolean
  duration: number | null
  onAction: () => void
  onPause: (why: string) => void
  onResume: (why: string) => void
}) {
  // 「元に戻す」がある知らせだけ、下に残り時間の帯（Figma「試作-知らせの一覧」）。出たときの長さで減らしはじめる
  const [barMs] = useState(() => (toast.kind === 'undo' && toast.action && duration ? duration : null))
  return (
    <div
      className={`toast toast-${toast.kind}${toast.action ? ' has-action' : ''}${leaving ? ' leaving' : ''}`}
      role={toast.kind === 'error' ? 'alert' : 'status'}
      aria-live={toast.kind === 'error' ? 'assertive' : 'polite'}
      onMouseEnter={() => onPause('hover')}
      onMouseLeave={() => onResume('hover')}
    >
      {toast.kind === 'copy' && <img className="toast-icon" src={toastCheck} alt="" width={16} height={16} />}
      {toast.kind === 'error' && <img className="toast-icon" src={toastWarning} alt="" width={16} height={16} />}
      <span className="toast-text">{toast.text}</span>
      {toast.action && !leaving && (
        <button
          type="button"
          className="toast-button"
          onFocus={() => onPause('focus')}
          onBlur={() => onResume('focus')}
          onClick={() => {
            onAction()
            toast.action!.run()
          }}
        >
          {toast.action.label}
        </button>
      )}
      {barMs !== null && <span className="toast-bar" style={{ animationDuration: `${barMs}ms` }} aria-hidden="true" />}
    </div>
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
