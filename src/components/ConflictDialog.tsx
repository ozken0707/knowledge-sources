import { Modal } from './Modal'

/**
 * 同じ要素の競合のときだけ出す確認（仕様書 4.3。見た目は画面案 D-競合）。黙って上書きしない。
 * 動きは仕様書どおり、どちらの変更を残すかを本人が選ぶ。
 * フォームの上に小さいモーダルが重なっていても、必ず一番上に出す（v35。CSS の .conflict-dialog-backdrop で重なり順を上げる）
 */
export function ConflictDialog({
  message,
  canKeepMine,
  onChoose,
}: {
  message: string
  canKeepMine: boolean
  onChoose: (choice: 'mine' | 'theirs') => void
}) {
  return (
    <Modal title="ほかの端末で変更されています" onClose={() => {}} className="conflict-dialog" closable={false}>
      <p className="confirm-message">{message}</p>
      {!canKeepMine && <p className="hint">参照先が無くなっているため、この変更はそのままでは保存できません。</p>}
      <div className="modal-actions">
        {/* どちらも同じ重さのボタン（灰色の地 #F2F2F4。Figma「試作-競合」）。どちらかを勧めない */}
        <button type="button" className={canKeepMine ? 'choice-button' : 'primary'} onClick={() => onChoose('theirs')}>
          ほかの端末の変更を残す
        </button>
        {canKeepMine && (
          <button type="button" className="choice-button" onClick={() => onChoose('mine')}>
            この画面の変更で上書き
          </button>
        )}
      </div>
    </Modal>
  )
}
