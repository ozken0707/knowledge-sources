// ログインとデータファイル選びの画面（仕様書 3.3・4.5・4.6）。ログインしていない間はデータを見せない
import { useEffect, useState } from 'react'
import type { DriveFileInfo } from '../lib/googleDrive'
import { MAIN_FILE_NAME } from '../lib/googleDrive'
import { preloadGoogleAuth } from '../lib/auth'
import { THEME_COLORS } from '../lib/types'

const formatTime = (iso: string) => new Date(iso).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })

/** ログイン画面（画面案 D-ログイン） */
export function LoginScreen({ appName, appIcon, onSignIn }: { appName: string; appIcon: string; onSignIn: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(preloadGoogleAuth, [])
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
    <main className="login">
      {/* 白いカード（幅 420・角丸 16・枠 #EBEBEE）の中に、扉 → 名前 → 説明 → テーマの8色のうち6色の点 → ボタン → 補足2行（Figma「試作-ログイン」） */}
      <div className="login-card">
        <img className="login-icon" src={appIcon} width={88} height={88} alt="" />
        <h1>{appName}</h1>
        <p className="login-lead">知識のソースを、テーマとトピックで整理する</p>
        <p className="login-dots" aria-hidden="true">
          {THEME_COLORS.slice(0, 6).map((c) => (
            <span key={c.value} style={{ background: c.value }} />
          ))}
        </p>
        <button type="button" className="primary login-button" onClick={signIn} disabled={busy}>
          {busy ? 'ログイン中…' : 'Google でログイン'}
        </button>
        <p className="login-note">
          データは自分の Google Drive に保存されます。
          <br />
          アプリが読めるのは、このアプリで作ったファイルだけです。
        </p>
        {error && <p className="form-error">{error}</p>}
      </div>
    </main>
  )
}

/** 印の付いたファイルが0件: 自動で作成せず、アカウントを示して本人に確認する（仕様書 4.5） */
export function CreateFileScreen({
  email,
  onPickFolder,
  onCreate,
  onSwitchAccount,
}: {
  email: string
  onPickFolder: () => Promise<{ id: string; name: string } | null>
  onCreate: (folderId: string) => Promise<void>
  onSwitchAccount: () => void
}) {
  const [folder, setFolder] = useState<{ id: string; name: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (task: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await task()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="setup">
      <h1>データの新規作成</h1>
      <p>
        <strong>{email}</strong> の Google Drive に、このアプリのデータが見つかりませんでした。
      </p>
      <p className="hint">
        別のアカウントでデータを作っている場合や、別の端末で作った直後の場合も、見つからないことがあります。
        心当たりがあるときは、作成せずにアカウントを確認するか、少し待ってから開き直してください。
      </p>
      <p>
        このアカウントでデータを新規作成します。保存先のフォルダを選んでください（{MAIN_FILE_NAME} を作ります）。
      </p>
      <div className="setup-actions">
        <button type="button" onClick={() => run(async () => setFolder((await onPickFolder()) ?? folder))} disabled={busy}>
          {folder ? 'フォルダを選び直す' : '保存先のフォルダを選ぶ'}
        </button>
        {folder && <span>保存先: {folder.name}</span>}
      </div>
      <div className="setup-actions">
        <button type="button" className="primary" disabled={busy || !folder} onClick={() => folder && run(() => onCreate(folder.id))}>
          {busy ? '処理中…' : `${email} でデータを作成する`}
        </button>
        <button type="button" onClick={onSwitchAccount} disabled={busy}>
          別のアカウントでログインし直す
        </button>
      </div>
      {error && <p className="form-error">{error}</p>}
    </main>
  )
}

/** 印の付いたファイルが2件以上: 処理を止めて本人に選ばせる（仕様書 4.5） */
export function ChooseFileScreen({ files, onChoose }: { files: DriveFileInfo[]; onChoose: (fileId: string) => void }) {
  return (
    <main className="setup">
      <h1>データファイルが複数あります</h1>
      <p>このアプリのデータファイルが {files.length} 件見つかりました。使うファイルを選んでください。</p>
      <p className="hint">使わないほうは、Drive 上で中身を確かめてから整理してください（アプリからは消しません）。</p>
      <ul className="file-choices">
        {[...files]
          .sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime))
          .map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => onChoose(f.id)}>
                {f.name}
                <span className="hint">
                  最終更新 {formatTime(f.modifiedTime)}・ID {f.id}
                </span>
              </button>
            </li>
          ))}
      </ul>
    </main>
  )
}

export function SetupError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="status-message error">
      <p>データファイルを探せませんでした。</p>
      <p className="detail">{message}</p>
      <button type="button" onClick={onRetry}>
        再試行
      </button>
    </div>
  )
}
