// 自動バックアップの画面（v45。Muse の仕様書 v20 23章）: アカウントメニューの項目の中身と、設定のダイアログ。
// 見た目は Figma のセクション「試作 自動バックアップ」（v46 単位17）
import { useState } from 'react'
import { NO_DATA_TEXT, type AutoBackup } from '../data/useAutoBackup'
import type { BackupRecord, BackupResult } from '../lib/autoBackup'
import { errorText } from './errorText'
import { Icon } from './Icons'
import { Modal } from './Modal'

const formatDay = (iso: string, withYear = false) =>
  new Date(iso).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo', year: withYear ? 'numeric' : undefined, month: 'long', day: 'numeric' })

/** メニューの項目: 1段目「自動バックアップ」、2段目に保存先と最後に保存した日。保存できていなければ赤で残す */
export function AutoBackupLabel({ record }: { record: BackupRecord | null }) {
  return (
    <span className="backup-item">
      <span>自動バックアップ</span>
      {record?.failure ? (
        <span className="backup-item-note failed">保存できていません</span>
      ) : (
        <span className="backup-item-note">
          {record ? (
            <>
              <span className="backup-item-folder">{record.folder.name}</span>
              <span className="backup-item-day">{record.lastSavedAt ? `${formatDay(record.lastSavedAt)}に保存` : 'まだ保存していません'}</span>
            </>
          ) : (
            '保存先を選んでいません'
          )}
        </span>
      )}
    </span>
  )
}

export function AutoBackupDialog({ backup }: { backup: AutoBackup }) {
  const { record } = backup
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const close = () => backup.setDialogOpen(false)

  const run = async (task: () => Promise<BackupResult | null>) => {
    setBusy(true)
    setSaved(false)
    setError(null)
    try {
      const result = await task()
      setSaved(result?.kind === 'saved')
      if (result?.kind === 'skipped' && result.why === 'noData') setError(NO_DATA_TEXT)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const stop = async () => {
    setBusy(true)
    setSaved(false)
    setError(null)
    try {
      await backup.stop() // 止められたらダイアログは閉じる
    } catch (e) {
      setError(`止められませんでした（${e instanceof Error ? e.message : String(e)}）`)
      setBusy(false)
    }
  }

  return (
    <Modal title="自動バックアップ" onClose={close}>
      <div className="confirm-message">
        <p>その日はじめて開いたときに、データをこのMacのフォルダへ保存します。新しい順に30個残します。</p>
        {record && (
          <dl className="import-counts backup-status">
            <div>
              <dt>保存先のフォルダ</dt>
              <dd>{record.folder.name}</dd>
            </div>
            <div>
              <dt>最後に保存した日</dt>
              <dd>{record.lastSavedAt ? formatDay(record.lastSavedAt, true) : 'まだありません'}</dd>
            </div>
          </dl>
        )}
        {record?.failure && (
          <p className="import-warning">
            <Icon name="warning" size={15} />
            <span>
              保存できていません
              <br />
              {record.failure.message}
            </span>
          </p>
        )}
      </div>
      <p className="confirm-note">Googleドライブと同期していないフォルダがおすすめです。</p>
      {record && (
        <button type="button" className="backup-stop" onClick={() => void stop()} disabled={busy || backup.saving}>
          自動バックアップを止める
        </button>
      )}
      {error && <p className="form-error">{error}</p>}
      <div className="modal-actions">
        {(busy || saved) && (
          <span className="saving" role="status">
            {busy && <span className="spinner" aria-hidden="true" />}
            {busy ? '保存中…' : '保存しました'}
          </span>
        )}
        <button type="button" onClick={close}>
          閉じる
        </button>
        <button type="button" className={record ? undefined : 'primary'} onClick={() => void run(backup.choose)} disabled={busy}>
          {record ? 'フォルダを変える' : 'フォルダを選ぶ'}
        </button>
        {record?.failure && (
          <button type="button" className="primary" onClick={() => void run(backup.retry)} disabled={busy}>
            {record.failure.reason === 'permission' ? '許可して保存' : 'もう一度保存'}
          </button>
        )}
      </div>
    </Modal>
  )
}
