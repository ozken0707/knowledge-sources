import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { AutoBackupDialog, AutoBackupLabel } from './components/AutoBackup'
import { Icon } from './components/Icons'
import { ImportData, type ImportDataHandle } from './components/ImportData'
import { Menu } from './components/Menu'
import { Modal } from './components/Modal'
import { Sidebar } from './components/Sidebar'
import { DataProvider, useData } from './data/DataContext'
import { createDriveRepository, type LocateResult } from './data/driveRepository'
import { createMemoryRepository } from './data/memoryRepository'
import { AuthError, type Repository } from './data/repository'
import { createGoogleAuth, preloadGoogleAuth, REFRESH_IF_LESS_THAN_MS, WrongAccountError, type Auth } from './lib/auth'
import { downloadJson } from './lib/exportJson'
import { createDriveApi, NetworkError, type DriveFileInfo } from './lib/googleDrive'
import { pickDriveItem, pickFolder } from './lib/googlePicker'
import { removeOldSession } from './lib/oldSession'
import { consumeUpdatedNotice, waitForUpdateCheck } from './lib/pwa'
import { paths, useRoute, type Route } from './lib/router'
import { APP_ICON } from './lib/appIcon'
import { isSlashKey } from './lib/keys'
import { loadSidebarOpen, storeSidebarOpen } from './lib/sidebarState'
import { createStartup, type Startup } from './lib/startup'
import { clearPendingShared, pendingShared } from './lib/share'
import { SourceForm } from './components/SourceForm'
import { InProgressPage } from './pages/InProgressPage'
import { OrphansPage } from './pages/OrphansPage'
import { SearchPage } from './pages/SearchPage'
import { ChooseFileScreen, CreateFileScreen, LoginScreen, SetupError } from './pages/SetupScreens'
import { ThemePage } from './pages/ThemePage'
import { TopPage } from './pages/TopPage'

const config = {
  clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined,
  apiKey: import.meta.env.VITE_GOOGLE_API_KEY as string | undefined,
  appId: import.meta.env.VITE_GOOGLE_APP_ID as string | undefined,
}

/**
 * 読み込み中（v39 単位12e。Figma「試作-読み込み中」）: 中身の形をした灰色の骨組み（#EDEDF0、明滅はしない）。
 * 見出し帯・絞り込み欄・トピック見出しと行3つ×2。300ms たっても終わらないときだけフェードで出す（.wait）
 */
/*
 * 読み込み中の骨組み（Muse の仕様書 v19 22.1）。開く画面の形に合わせる。300ms を超えたときだけフェードで出す（CSS の .wait）。
 * - トップ: 帯なし。「続きから」の棒＋枠だけのカード3つ、「テーマ」の棒、絞り込み欄の形、テーマのカードの形6つ（PC は2列）。
 *   並びは本物のトップと同じ部品の配置（.continue-cards・.theme-cards）を使い、中身が出ても形が跳ねないようにする。
 * - テーマ画面: 今のまま（見出し帯はヘッダーのすぐ下）。
 * - そのほか（検索・進行中のソース・未所属）: 帯なしで見出しの棒＋行の骨組み
 */
function LoadingSkeleton({ route }: { route: Route }) {
  const status = (
    <p className="visually-hidden" role="status">
      読み込み中…
    </p>
  )
  const rows = [270, 370, 213]
  const rowSkeleton = (key: number, w: number) => (
    <div key={key} className="sk-row">
      <span className="sk sk-icon" />
      <span className="sk sk-line" style={{ width: w }} />
      <span className="sk sk-badge" />
    </div>
  )
  if (route.name === 'top') {
    return (
      <main className="top-page skeleton sk-top wait" aria-busy="true">
        {status}
        <div aria-hidden="true">
          <span className="sk sk-continue-title" />
          <ul className="continue-cards">
            {[0, 1, 2].map((i) => (
              <li key={i} className="sk-continue-card">
                <span className="sk sk-continue-name" />
                <span className="sk sk-continue-theme" />
              </li>
            ))}
          </ul>
          <span className="sk sk-top-title" />
          <span className="sk sk-filter" />
          <ul className="theme-cards">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <li key={i} className="sk-theme-card">
                <span className="sk-theme-card-head">
                  <span className="sk sk-theme-name" />
                  <span className="sk sk-theme-count" />
                </span>
                <span className="sk-theme-chips">
                  <span className="sk sk-chip" />
                  <span className="sk sk-chip" />
                  <span className="sk sk-chip" />
                </span>
                <span className="sk sk-theme-progress" />
              </li>
            ))}
          </ul>
        </div>
      </main>
    )
  }
  if (route.name !== 'theme') {
    return (
      <main className="theme-page skeleton sk-plain wait" aria-busy="true">
        {status}
        <div aria-hidden="true">
          <span className="sk sk-page-title" />
          <div className="sk-group">
            {[...rows, 320, 250].map((w, i) => rowSkeleton(i, w))}
          </div>
        </div>
      </main>
    )
  }
  return (
    <main className="theme-page skeleton wait" aria-busy="true">
      {status}
      {/* 帯の形はやめ、トップの骨組みと同じ白い地に題名の棒を置く（v44、本人の要望） */}
      <div className="sk-theme-head" aria-hidden="true">
        <span className="sk sk-title" />
        <span className="sk sk-counts" />
      </div>
      <div aria-hidden="true">
        <span className="sk sk-filter" />
        {[0, 1].map((g) => (
          <div key={g} className="sk-group">
            <span className="sk sk-heading" />
            {rows.map((w, i) => rowSkeleton(i, w))}
          </div>
        ))}
      </div>
    </main>
  )
}

function Routes() {
  const route = useRoute()
  const { loadState, reload } = useData()

  // 「読み込み中…」は 300ms たっても終わらないときだけフェードで出す（v22。CSS の .wait）
  if (loadState.kind === 'loading') return <LoadingSkeleton route={route} />
  if (loadState.kind === 'error') {
    // 失敗を空表示にしない。理由を出して再試行できるようにする（仕様書 3.1）
    return (
      <div className="status-message error">
        <p>データを読み込めませんでした。</p>
        <p className="detail">{loadState.message}</p>
        <button type="button" onClick={() => void reload()}>
          再試行
        </button>
      </div>
    )
  }
  if (loadState.kind === 'invalid') {
    // 読み取り専用のエラー状態。保存も初回作成もしない（仕様書 4.5）
    return (
      <div className="status-message error">
        <p>データファイルに問題があるため、読み取り専用で止めています。保存は行いません。</p>
        <ul className="detail">
          {loadState.messages.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
        <p className="detail">Drive 上のファイル（版の履歴）や書き出したバックアップで直してから、再読み込みしてください。</p>
        <button type="button" onClick={() => void reload()}>
          再読み込み
        </button>
      </div>
    )
  }

  return (
    <>
      {route.name === 'top' && <TopPage />}
      {route.name === 'theme' && <ThemePage themeId={route.themeId} />}
      {route.name === 'orphans' && <OrphansPage />}
      {route.name === 'inProgress' && <InProgressPage />}
      {route.name === 'search' && <SearchPage key={route.q ?? ''} initialQuery={route.q} />}
      <ShareIntake />
      {route.name === 'notFound' && (
        <main>
          <a className="back" href={paths.top}>
            ← テーマへ
          </a>
          <p className="empty">ページが見つかりません。</p>
        </main>
      )}
    </>
  )
}

/**
 * 共有（Android の Chrome など）・ブックマークレット（Mac）から開いたとき（v30。Muse の仕様書 v9 16.1。Figma「全体1-共有から追加-SP」）。
 * データを読み込めたら、タイトルと行き先を入れたソースの追加フォームを開く。トピックは未選択。閉じたら控えを消す
 */
function ShareIntake() {
  const [shared, setShared] = useState(pendingShared)
  if (!shared) return null
  const close = () => {
    clearPendingShared()
    setShared(null)
  }
  return <SourceForm initial={shared} notice="共有から開きました。タイトルとURLを入れてあります" onClose={close} />
}

const APP_NAME = 'KnowledgeSources'

/**
 * ヘッダーのメールアドレス（仕様書 v16 5.5）: PC は全文、スマホは @ より前だけ。入らなければ省略記号で切る。
 * 両方を置いておき、どちらを見せるかは画面の幅（CSS）で決める
 */
function EmailText({ email }: { email: string }) {
  const at = email.indexOf('@')
  const local = at > 0 ? email.slice(0, at) : email
  return (
    <span className="account-email">
      <span className="email-full">{email}</span>
      <span className="email-local">{local}</span>
    </span>
  )
}

function Shell({ account, sidebar = false, children }: { account: ReactNode; sidebar?: boolean; children: ReactNode }) {
  // 新しい版に差し替わったら小さく知らせる（仕様書 3.1）
  const [updated, setUpdated] = useState(consumeUpdatedNotice)
  const route = useRoute()
  // PC 幅のサイドバー。開閉の状態は端末に覚える（仕様書 v11 5.5）
  const [sidebarOpen, setSidebarOpen] = useState(loadSidebarOpen)
  /*
   * 開け閉めの動き（Muse の仕様書 v18 21.3）: 開くときは左から 200ms で出し、中身の列も同じ間に横へ動く（サイドバーの左の余白を
   * -幅 → 0 にする）。閉じるときは同じ動きを逆に再生してから消す。「視差効果を減らす」ではすぐ切り替える。
   * 起動したときや、開いたまま画面を移るときは動かさない
   */
  const [sidebarMotion, setSidebarMotion] = useState<'in' | 'out' | null>(null)
  const sidebarTimer = useRef(0)
  const toggleSidebar = (open: boolean) => {
    window.clearTimeout(sidebarTimer.current)
    storeSidebarOpen(open)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setSidebarMotion(null)
      setSidebarOpen(open)
      return
    }
    if (open) {
      setSidebarOpen(true)
      setSidebarMotion('in')
      sidebarTimer.current = window.setTimeout(() => setSidebarMotion(null), 200)
    } else {
      setSidebarMotion('out')
      sidebarTimer.current = window.setTimeout(() => {
        setSidebarOpen(false)
        setSidebarMotion(null)
      }, 200)
    }
  }
  useEffect(() => () => window.clearTimeout(sidebarTimer.current), [])
  // スマホ幅のドロワー。開閉は覚えない（毎回閉じた状態から始める）
  const [drawerOpen, setDrawerOpen] = useState(false)
  /*
   * 閉じる動き（v39 単位10。Muse の仕様書 v16 20.2）: 200ms で左へ戻し、幕も 200ms で消す。閉じている途中は幕を押せない。
   * 途中でもう一度開いたら、閉じる動きをやめてそのまま開く。「動きを減らす」のときはすぐ消す
   */
  const [drawerClosing, setDrawerClosing] = useState(false)
  const drawerTimer = useRef(0)
  const openDrawer = () => {
    window.clearTimeout(drawerTimer.current)
    setDrawerClosing(false)
    setDrawerOpen(true)
  }
  const closeDrawer = useCallback(() => {
    window.clearTimeout(drawerTimer.current)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDrawerClosing(false)
      setDrawerOpen(false)
      return
    }
    setDrawerClosing(true)
    drawerTimer.current = window.setTimeout(() => {
      setDrawerOpen(false)
      setDrawerClosing(false)
    }, 200)
  }, [])
  useEffect(() => () => window.clearTimeout(drawerTimer.current), [])
  useEffect(() => {
    if (!drawerOpen || drawerClosing) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeDrawer()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerOpen, drawerClosing, closeDrawer])
  // 「/」で検索画面へ（上部バーの「ソースを検索」欄の「/」の印）。入力中・モーダルの中では効かせない。
  // Mac の日本語入力が「かな」のときは e.key が「/」にならない（「・」など）ので、Shift なしの e.code === 'Slash' も受ける。
  // 検索画面にいるときは検索欄にフォーカスを移す（Muse の仕様書 v18 21.1）
  useEffect(() => {
    if (!sidebar) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return
      if (!isSlashKey(e)) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      if (document.querySelector('.modal-backdrop')) return
      e.preventDefault()
      if (location.hash.startsWith(paths.search)) {
        document.querySelector<HTMLInputElement>('.search-page .search-box input')?.focus()
        return
      }
      location.hash = paths.search
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sidebar])
  const showSidebar = sidebar && sidebarOpen
  // 閉じる動きの途中は、もう閉じたものとして扱う（ボタンを押したらまた開く）
  const sidebarShown = sidebarOpen && sidebarMotion !== 'out'
  const onSearch = route.name === 'search'
  return (
    <div className={`app page-${route.name}${showSidebar ? ' with-sidebar' : ''}`}>
      {/* 上部バー（Figma の部品「上部バー」。高さ 53px・下に線）。全画面・全幅で共通（アプリ名 18px Bold） */}
      <header className="app-header">
        <div className="app-header-start">
          {sidebar && (
            <button
              type="button"
              className="header-icon-button drawer-open"
              aria-label="メニューを開く"
              aria-expanded={drawerOpen && !drawerClosing}
              aria-controls="drawer"
              onClick={openDrawer}
            >
              <Icon name="menu22" size={22} />
            </button>
          )}
          {/* PC 幅のサイドバーの開閉。開いているときも閉じているときも出す */}
          {sidebar && (
            <button
              type="button"
              className="header-icon-button sidebar-open"
              aria-label={sidebarShown ? 'サイドバーを閉じる' : 'サイドバーを開く'}
              title={sidebarShown ? 'サイドバーを閉じる' : 'サイドバーを開く'}
              aria-expanded={sidebarShown}
              onClick={() => toggleSidebar(!sidebarShown)}
            >
              <Icon name="menu" size={20} />
            </button>
          )}
          {/* アプリ名の左に扉のアイコン（26px）。アイコンとアプリ名を押すとトップへ戻る（押せる範囲は 44px 四方以上。v16 5.5） */}
          <a href={paths.top} className="app-title" title="トップへ">
            <img className="app-icon" src={APP_ICON} width={26} height={26} alt="" />
            {APP_NAME}
          </a>
        </div>
        {/* 全体の検索の入口: PC は「ソースを検索」欄と「/」の印、スマホは虫眼鏡のアイコン（Muse の仕様書 v16 12.1。Figma 画面案 E） */}
        {sidebar && (
          <a
            href={paths.search}
            className={`header-search-field${onSearch ? ' current' : ''}`}
            aria-current={onSearch ? 'page' : undefined}
          >
            <Icon name="search" size={16} />
            <span className="header-search-text">ソースを検索</span>
            <kbd className="header-search-key">/</kbd>
          </a>
        )}
        <div className="app-header-end">
          {sidebar && (
            <a
              href={paths.search}
              className={`header-icon-button header-search${onSearch ? ' current' : ''}`}
              aria-label="検索"
              title="検索"
              aria-current={onSearch ? 'page' : undefined}
            >
              <Icon name="search22" size={22} />
            </a>
          )}
          {/* ログイン中のアカウントを常に表示する（仕様書 4.5） */}
          <div className="account">{account}</div>
        </div>
      </header>
      {updated && (
        <div className="update-banner" role="status">
          新しい版に更新しました
          <button type="button" className="small" onClick={() => setUpdated(false)}>
            閉じる
          </button>
        </div>
      )}
      <div className="app-body">
        {showSidebar && <Sidebar variant="sidebar" route={route} onClose={() => toggleSidebar(false)} motion={sidebarMotion} />}
        {sidebar && drawerOpen && (
          <div className={drawerClosing ? 'drawer-layer closing' : 'drawer-layer'}>
            <div className="drawer-scrim" onClick={closeDrawer} aria-hidden="true" />
            <Sidebar variant="drawer" route={route} onClose={closeDrawer} />
          </div>
        )}
        <div className="app-main">
          <div className="app-column">{children}</div>
        </div>
      </div>
    </div>
  )
}

/**
 * ヘッダーのメールアドレスから開くアカウントメニュー（仕様書 v8 5.1。画面案 D-アカウントメニュー）。
 * 「データを書き出す（JSON）」は Drive から最新を読み直してから書き出す（6章 9）。
 * 「データを読み込む（JSON）」は検査してから、確認のうえファイル全体を置き換える（v14 6章 11）。
 * 「自動バックアップ」は PC だけ（v45。Muse の仕様書 v20 23章）
 */
function AccountMenu({ email, onLogout }: { email: string; onLogout: () => void }) {
  const { fetchLatest, notify, autoBackup } = useData()
  const [exporting, setExporting] = useState(false)
  const importer = useRef<ImportDataHandle>(null)
  const exportJson = async () => {
    setExporting(true)
    try {
      downloadJson(await fetchLatest())
    } catch (e) {
      notify(`書き出せませんでした（${e instanceof Error ? e.message : String(e)}）`)
    } finally {
      setExporting(false)
    }
  }
  return (
    <>
      <Menu
        trigger={
          <>
            {exporting ? <span className="account-email">書き出し中…</span> : <EmailText email={email} />}
            <Icon name="chevronDown" size={14} className="caret" />
          </>
        }
        triggerLabel={`アカウント（${email}）のメニュー`}
        triggerClassName="account-button"
        disabled={exporting}
        listClassName="account-menu"
        // 上に「ログイン中」とメールアドレス、下に線（Figma「試作-アカウントメニュー」）
        header={
          <>
            <span className="menu-header-label">ログイン中</span>
            <span className="menu-header-email">{email}</span>
          </>
        }
        items={[
          { label: 'データを書き出す（JSON）', icon: <Icon name="download" size={16} />, onSelect: () => void exportJson() },
          // 書き出しの下に置く（v14。画面案 D-アカウントメニュー）
          { label: 'データを読み込む（JSON）', icon: <Icon name="upload" size={16} />, onSelect: () => importer.current?.open() },
          ...(autoBackup
            ? [
                {
                  label: <AutoBackupLabel record={autoBackup.record} />,
                  icon: <Icon name="folderDown" size={16} />,
                  onSelect: () => autoBackup.setDialogOpen(true),
                },
              ]
            : []),
          { label: 'ログアウト', icon: <Icon name="logout" size={16} />, onSelect: onLogout, separatorBefore: true },
        ]}
      />
      <ImportData ref={importer} />
      {autoBackup?.dialogOpen && <AutoBackupDialog backup={autoBackup} />}
    </>
  )
}

/** ログインが切れたときの再ログイン。下のフォームは閉じず、入力はそのまま（仕様書 4.6） */
function ReloginDialog({ email, onSignIn }: { email: string; onSignIn: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const signIn = async () => {
    setBusy(true)
    setError(null)
    try {
      await onSignIn()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }
  return (
    <Modal title="ログインの有効期限が切れました" onClose={() => {}} closable={false} className="relogin-dialog">
      {/* 藍の淡い地 36px（角丸 10）の中に鍵 18px → 12px → 本文 14px と、アカウントの案内 12px（Figma「試作-再ログイン」） */}
      <div className="relogin-body">
        <span className="relogin-icon" aria-hidden="true">
          <Icon name="lock" size={18} />
        </span>
        <div>
          <p className="relogin-text">入力中の内容はそのまま残っています。もう一度ログインすると、続きから自動で進みます。</p>
          <p className="relogin-account">{email} でログインしてください。</p>
          {error && <p className="form-error">{error}</p>}
        </div>
      </div>
      <div className="modal-actions">
        <button type="button" className="primary" onClick={signIn} disabled={busy}>
          {busy ? 'ログイン中…' : 'もう一度ログイン'}
        </button>
      </div>
    </Modal>
  )
}

type Phase =
  | { kind: 'locating' }
  | { kind: 'create' }
  | { kind: 'choose'; files: DriveFileInfo[] }
  | { kind: 'ready' }
  | { kind: 'error'; message: string }

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

/**
 * 認証と、開いたときの自動ログインはアプリ全体で1つ。描画のたびに作り直さない（開発時の StrictMode で2回描画されても1つのまま）
 */
const loginByClient = new Map<string, { auth: Auth; startup: Startup }>()
function getLogin(clientId: string): { auth: Auth; startup: Startup } {
  let login = loginByClient.get(clientId)
  if (!login) {
    removeOldSession(localStorage)
    preloadGoogleAuth()
    const auth = createGoogleAuth({
      clientId,
      scope: DRIVE_SCOPE,
      storagePrefix: 'knowledge-sources',
      fetchEmail: (token) => createDriveApi(() => token).getAccountEmail(),
    })
    const startup = createStartup({
      auth,
      waitForUpdateCheck,
      isOnline: () => navigator.onLine,
      onOnline: (listener) => window.addEventListener('online', listener),
      log: (message) => console.info(message),
    })
    login = { auth, startup }
    loginByClient.set(clientId, login)
  }
  return login
}

function DriveApp({ clientId, apiKey, appId }: { clientId: string; apiKey: string; appId: string }) {
  const { auth, startup } = getLogin(clientId)
  const session = useSyncExternalStore(auth.subscribe, () => auth.current())
  const starting = useSyncExternalStore(startup.subscribe, startup.state)
  useEffect(() => startup.start(), [startup])
  const repo = useMemo(
    () =>
      createDriveRepository(
        createDriveApi(() => auth.current()?.accessToken ?? null),
        // 401: トークンを捨て、入力を保持したまま再ログインを促す。操作の途中では自動で取り直さない
        () => {
          auth.invalidate()
          return false
        },
      ),
    [auth],
  )
  const [phase, setPhase] = useState<Phase>({ kind: 'locating' })
  const [relogin, setRelogin] = useState(false)
  const switchingAccount = useRef(false)
  const reloginWaiters = useRef<(() => void)[]>([])

  const signIn = useCallback(
    async (selectAccount = false) => {
      await auth.signIn({ selectAccount })
      switchingAccount.current = false
    },
    [auth],
  )

  const applyLocate = useCallback(
    (r: LocateResult | null) => {
      if (!r) return setPhase({ kind: 'ready' })
      if (r.kind === 'one') {
        repo.open(r.file.id)
        setPhase({ kind: 'ready' })
      } else if (r.kind === 'none') setPhase({ kind: 'create' })
      else setPhase({ kind: 'choose', files: r.files })
    },
    [repo],
  )

  const handleSetupError = useCallback((e: unknown) => {
    if (e instanceof AuthError) return // ログイン画面に戻る（session が null になっている）
    setPhase({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
  }, [])

  // ログインしたら、印の付いたファイルを探す
  const loggedIn = !!session
  useEffect(() => {
    if (!loggedIn || phase.kind !== 'locating') return
    let cancelled = false
    repo.locate().then(
      (r) => !cancelled && applyLocate(r),
      (e) => !cancelled && handleSetupError(e),
    )
    return () => {
      cancelled = true
    }
  }, [loggedIn, phase.kind, repo, applyLocate, handleSetupError])

  // 戻ってきたときの取り直し（失敗しても投げない）。トークンがまだ使えるならそのまま続け、切れていたら次の読み直しで再ログインの画面になる
  const refreshing = useRef<Promise<void> | null>(null)
  const refreshLogin = useCallback(async () => {
    if (!navigator.onLine) return
    const p = auth.ensureFresh(REFRESH_IF_LESS_THAN_MS).catch((e: unknown) => {
      console.info(`ログインを取り直せませんでした: ${e instanceof Error ? e.message : String(e)}`)
    })
    refreshing.current = p
    await p
    refreshing.current = null
  }, [auth])

  const requestLogin = useCallback(async () => {
    // 戻ってきたときの取り直しの途中なら、その結果を待つ（取れたら再ログインの画面を出さずに続ける）
    if (refreshing.current) {
      await refreshing.current
      if (auth.current()) return
    }
    await new Promise<void>((resolve) => {
      reloginWaiters.current.push(resolve)
      setRelogin(true)
    })
  }, [auth])

  // ログイン中（切れたあと・自動ログインの途中も）のアカウント
  const accountLabel = auth.lastEmail() ?? ''

  const relogIn = async () => {
    try {
      await auth.signIn({ expectedEmail: accountLabel })
    } catch (e) {
      if (!(e instanceof WrongAccountError)) throw e
      throw new Error(`別のアカウント（${e.email}）でログインしました。${accountLabel} でログインしてください`, { cause: e })
    }
    setRelogin(false)
    const waiters = reloginWaiters.current
    reloginWaiters.current = []
    waiters.forEach((w) => w())
  }

  // 画面を使っている途中（ready）でトークンが切れても、データと入力は消さずに再ログインを促す
  // 開いたときの自動ログインが終わるまでは、ログイン画面を出さずに待つ
  if (phase.kind !== 'ready' && !session && starting === 'done') {
    // ログイン画面はヘッダーなし（画面案 D-ログイン）
    return <LoginScreen appName={APP_NAME} appIcon={APP_ICON} onSignIn={() => signIn(switchingAccount.current)} />
  }

  const logout = () => {
    // この端末のログイン状態を捨てるだけ（Google 側の同意は取り消さない。4.6）
    auth.signOut()
    setRelogin(false)
    setPhase({ kind: 'locating' })
  }

  let body: ReactNode
  if (!session && starting === 'offline') body = <SetupError message={new NetworkError().message} onRetry={startup.retry} />
  else if (phase.kind === 'locating') body = <p className="status-message">データファイルを探しています…</p>
  else if (phase.kind === 'error') body = <SetupError message={phase.message} onRetry={() => setPhase({ kind: 'locating' })} />
  else if (phase.kind === 'choose')
    body = (
      <ChooseFileScreen
        files={phase.files}
        onChoose={(id) => {
          repo.open(id)
          setPhase({ kind: 'ready' })
        }}
      />
    )
  else if (phase.kind === 'create')
    body = (
      <CreateFileScreen
        email={accountLabel}
        onPickFolder={() => pickFolder({ accessToken: auth.current()!.accessToken, apiKey, appId })}
        onCreate={async (folderId) => {
          try {
            applyLocate(await repo.createAndOpen(folderId))
          } catch (e) {
            if (e instanceof AuthError) return
            throw e
          }
        }}
        onSwitchAccount={() => {
          // 別のアカウントで探し直す
          switchingAccount.current = true
          auth.signOut()
          setPhase({ kind: 'locating' })
        }}
      />
    )
  else
    return (
      <DataProvider
        repository={repo as Repository}
        requestLogin={requestLogin}
        refreshLogin={refreshLogin}
        account={accountLabel}
        pickDriveItem={async () => {
          // ログインが切れていたら、フォームの入力を残したまま再ログインを待ち、新しいトークンで続ける（仕様書 4.6）
          let session = auth.current()
          while (!session) {
            await requestLogin()
            session = auth.current()
          }
          return pickDriveItem({ accessToken: session.accessToken, apiKey, appId })
        }}
      >
        <Shell account={<AccountMenu email={accountLabel} onLogout={logout} />} sidebar>
          <Routes />
          {relogin && <ReloginDialog email={accountLabel} onSignIn={relogIn} />}
        </Shell>
      </DataProvider>
    )

  return (
    <Shell account={<EmailText email={accountLabel} />}>
      {body}
      {relogin && <ReloginDialog email={accountLabel} onSignIn={relogIn} />}
    </Shell>
  )
}

function MemoryApp() {
  const repository = useMemo(() => createMemoryRepository(), [])
  const requestLogin = useCallback(async () => {}, [])
  // 開発用: ?picker を付けたときだけ「GoogleDriveから選ぶ」を出し、偽のフォルダを選んだことにする（本物の Picker は Drive 版だけ）
  const fakePicker = new URLSearchParams(location.search).has('picker')
    ? async () => ({ name: '見本フォルダ', url: 'https://drive.google.com/drive/folders/sample', mimeType: 'application/vnd.google-apps.folder' })
    : null
  return (
    <DataProvider repository={repository} requestLogin={requestLogin} account="dev@example.com" pickDriveItem={fakePicker}>
      {/* 開発用: メモリ上のデータ（再読み込みで消えます）。ログアウトは読み込み直しで代用 */}
      <Shell account={<AccountMenu email="dev@example.com" onLogout={() => location.reload()} />} sidebar>
        <Routes />
      </Shell>
    </DataProvider>
  )
}

export default function App() {
  // 開発時は、OAuth の承認済み生成元が GitHub Pages だけのため、メモリ上の実装で画面を確かめる
  if (import.meta.env.DEV && !new URLSearchParams(location.search).has('drive')) return <MemoryApp />
  const { clientId, apiKey, appId } = config
  if (!clientId || !apiKey || !appId) {
    return <p className="status-message error">アプリの設定（VITE_GOOGLE_CLIENT_ID などの環境変数）が足りません。</p>
  }
  return <DriveApp clientId={clientId} apiKey={apiKey} appId={appId} />
}
