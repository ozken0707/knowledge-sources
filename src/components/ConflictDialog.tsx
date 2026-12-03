import { Modal } from './Modal'

/** 同じ要素の競合のときだけ出す確認（仕様書 4.3）。黙って上書きしない */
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
    <Modal title="ほかの端末での変更と重なりました" onClose={() => {}}>
      <p className="confirm-message">{message}</p>
      {!canKeepMine && <p className="hint">参照先が無くなっているため、この変更はそのままでは保存できません。</p>}
      <div className="modal-actions">
        <button type="button" onClick={() => onChoose('theirs')}>
          ほかの端末の変更を残す
        </button>
        {canKeepMine && (
          <button type="button" className="primary" onClick={() => onChoose('mine')}>
            自分の変更で上書きする
          </button>
        )}
      </div>
    </Modal>
  )
}
