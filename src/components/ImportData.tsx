import { forwardRef, useImperativeHandle, useRef, useState } from 'react'
import { useData } from '../data/DataContext'
import { parseDataFile } from '../data/validate'
import type { DataFile } from '../lib/types'
import { ConfirmDialog, Modal } from './Modal'

export interface ImportDataHandle {
  /** ファイルを選ぶ画面を開く */
  open: () => void
}

type State =
  | null
  | { kind: 'error'; messages: string[] }
  | { kind: 'confirm'; data: DataFile; fileName: string; migrated: boolean }

/**
 * データの読み込み（JSON）（仕様書 v14 6章 11。アカウントメニューから）。
 * 選んだファイルを検査し、問題があればエラーを出すだけで今のデータは変えない。
 * 問題が無ければ件数を出して「今のデータは置き換わります」の確認を出し、確認後にファイル全体を置き換える
 */
export const ImportData = forwardRef<ImportDataHandle>(function ImportData(_, ref) {
  const { importData, notify } = useData()
  const input = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<State>(null)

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
    setState({ kind: 'confirm', data: result.data, fileName: file.name, migrated: result.migrated })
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
              <p className="import-counts">
                テーマ {state.data.themes.length}件 ・ トピック {state.data.topics.length}件 ・ ソース {state.data.sources.length}件
              </p>
              {state.migrated && <p className="hint">古い形式（v1）のファイルなので、今の形式に変換して取り込みます。</p>}
              <p>
                <strong>今のデータは置き換わります。</strong>
              </p>
            </>
          }
          confirmLabel="読み込む"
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
