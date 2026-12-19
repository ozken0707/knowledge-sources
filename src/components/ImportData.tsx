import { forwardRef, useImperativeHandle, useRef, useState } from 'react'
import { useData } from '../data/DataContext'
import { parseDataFile } from '../data/validate'
import type { DataFile } from '../lib/types'
import { Icon } from './Icons'
import { downloadJson } from '../lib/exportJson'
import { ConfirmDialog, Modal } from './Modal'

export interface ImportDataHandle {
  /** ファイルを選ぶ画面を開く */
  open: () => void
}

type State =
  | null
  | { kind: 'error'; messages: string[] }
  | { kind: 'confirm'; data: DataFile; fileName: string; migrated: boolean; recolored: boolean }

/**
 * データの読み込み（JSON）（仕様書 v14 6章 11。アカウントメニューから）。
 * 選んだファイルを検査し、問題があればエラーを出すだけで今のデータは変えない。
 * 問題が無ければ件数を出して「今のデータは置き換わります」の確認を出し、確認後にファイル全体を置き換える
 */
export const ImportData = forwardRef<ImportDataHandle>(function ImportData(_, ref) {
  const { importData, notify, fetchLatest } = useData()
  const input = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<State>(null)
  // 確認の中の「今のデータを書き出す」（v40。Muse の仕様書 v17）。アカウントメニューの書き出しと同じ。確認は閉じない
  const [exporting, setExporting] = useState(false)
  const exportCurrent = async () => {
    setExporting(true)
    try {
      downloadJson(await fetchLatest())
    } catch (e) {
      notify(`書き出せませんでした（${e instanceof Error ? e.message : String(e)}）`)
    } finally {
      setExporting(false)
    }
  }

  useImperativeHandle(ref, () => ({ open: () => input.current?.click() }), [])

  const onFile = async (file: File | undefined) => {
    if (!file) return
    let text: string
    try {
      text = await file.text()
    } catch (e) {
      return setState({ kind: 'error', messages: [`ファイルを読めませんでした（${e instanceof Error ? e.message : String(e)}）`] })
    }
    const result = parseDataFile(text)
    if (!result.ok) {
      const head =
        result.reason === 'newerVersion'
          ? 'このアプリより新しい形式のファイルのため、取り込みません。'
          : 'このファイルは KnowledgeSources のデータとして読めないため、取り込みません。'
      return setState({ kind: 'error', messages: [head, ...result.messages] })
    }
    setState({ kind: 'confirm', data: result.data, fileName: file.name, migrated: result.converted, recolored: result.recolored })
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = '' // 同じファイルをもう一度選べるように
          void onFile(file)
        }}
      />
      {state?.kind === 'error' && (
        <Modal title="読み込めませんでした" onClose={() => setState(null)}>
          <p className="confirm-message">今のデータは変えていません。</p>
          <ul className="import-errors">
            {state.messages.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
          <div className="modal-actions">
            <button type="button" onClick={() => setState(null)}>
              閉じる
            </button>
          </div>
        </Modal>
      )}
      {state?.kind === 'confirm' && (
        <ConfirmDialog
          title="データを読み込みますか"
          message={
            <>
              <p>「{state.fileName}」を読み込みます。</p>
              {/* 件数は3つの箱（地 #F4F4F6・角丸 8、見出し 12px・数 18px。Figma「試作-データの読み込み」） */}
              <dl className="import-counts">
                <div>
                  <dt>テーマ</dt>
                  <dd>{state.data.themes.length}</dd>
                </div>
                <div>
                  <dt>トピック</dt>
                  <dd>{state.data.topics.length}</dd>
                </div>
                <div>
                  <dt>ソース</dt>
                  <dd>{state.data.sources.length}</dd>
                </div>
              </dl>
              {state.migrated && <p className="hint">古い形式のファイルなので、今の形式に変換して取り込みます。</p>}
              {/* 旧パレットの色は新しい8色に読み替える（v39。Muse の仕様書 v16 5.4） */}
              {state.recolored && <p className="hint">テーマの色を新しい8色に読み替えて取り込みます（あとで色を変更できます）。</p>}
              <p className="import-warning">
                <Icon name="warning" size={16} />
                今のデータは置き換わります。先に書き出しておくと戻せます。
              </p>
            </>
          }
          extra={
            <button type="button" className="import-export-button" onClick={() => void exportCurrent()} disabled={exporting}>
              今のデータを書き出す
            </button>
          }
          confirmLabel="置き換えて読み込む"
          onConfirm={async () => {
            await importData(state.data)
            notify('読み込みました')
          }}
          onClose={() => setState(null)}
        />
      )}
    </>
  )
})
