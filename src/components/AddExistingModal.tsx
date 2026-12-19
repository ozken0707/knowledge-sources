import { useState } from 'react'
import { useData, useLoadedData } from '../data/DataContext'
import { existingCandidates, hasManyEntrances } from '../lib/sourceViews'
import { themeStyle } from '../lib/themeColors'
import { entrancesOfSource, topicsOfTheme } from '../lib/selectors'
import { errorText } from './errorText'
import { Icon, PinMark } from './Icons'
import { KindIcon, MultiEntranceIcon } from './KindIcon'
import { Modal } from './Modal'
import { StatusLabel } from './StatusLabel'

/**
 * 既存のソースから追加（v30。Muse の仕様書 v9 15.1。Figma「追補5-既存のソースから追加-PC／SP-選択中／トピック未選択」）。
 * - 追加先は上部のチップで1つ選ぶ（開いているテーマのトピックだけ）。トピックが1つなら自動で選び、2つ以上なら未選択で開く
 *   （トピックの「⋮」・0件のトピックの入口から開いたときは、そのトピックを選んだ状態）。追加先を変えたらチェックはすべて外す
 * - 候補・並び・絞り込みは existingCandidates（src/lib/sourceViews.ts）
 * - 行のどこを押してもチェックの付け外し（タイトルを押してもリンクは開かない）。メモの印・「▾」は出さない
 * - 保存はまとめて1回。成功したら閉じ、追加された行を光らせる（対象のトピックまでスクロール）。失敗したら開いたまま、選択も残して理由を出す
 * - スマホは画面全体（チップは1行で横スクロール、ボタンは下に固定。CSS の .picker-modal）
 */
export function AddExistingModal({ themeId, topicId, onClose }: { themeId: string; topicId?: string; onClose: () => void }) {
  const data = useLoadedData()
  const { addLinks } = useData()
  const topics = topicsOfTheme(data, themeId)
  const [target, setTarget] = useState<string | null>(() => topicId ?? (topics.length === 1 ? topics[0].id : null))
  const [checked, setChecked] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 別の端末で追加先のトピックが消えたら、未選択に戻す
  const liveTarget = target && topics.some((t) => t.id === target) ? target : null
  const groups = liveTarget ? existingCandidates(data, themeId, liveTarget, query) : []
  const anyCandidate = liveTarget ? existingCandidates(data, themeId, liveTarget, '').length > 0 : false
  // 消えたソース・もう追加先に入ったソースは数えない（絞り込みで見えないだけのものは残す）
  const liveChecked = checked.filter((id) => data.sources.some((s) => s.id === id) && !data.sourceTopics.some((st) => st.sourceId === id && st.topicId === liveTarget))

  const chooseTopic = (id: string) => {
    if (id === liveTarget) return
    setTarget(id)
    setChecked([])
    setError(null)
  }
  const toggle = (id: string) => setChecked((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))

  const submit = async () => {
    if (!liveTarget || liveChecked.length === 0) return
    setBusy(true)
    setError(null)
    try {
      await addLinks(liveChecked.map((sourceId) => ({ sourceId, topicId: liveTarget })))
      onClose()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  return (
    <Modal title="既存のソースから追加" onClose={busy ? () => {} : onClose} className="picker-modal" sheet>
      {/* 題名の下にテーマ名（13px #6B7079。Figma「試作-既存のソースから追加」） */}
      <p className="modal-subject picker-subject">{data.themes.find((t) => t.id === themeId)?.name}</p>
      <div className="picker-head">
        <p className="picker-label" id="picker-target-label">
          追加先のトピック
        </p>
        <div className="picker-chips" role="radiogroup" aria-labelledby="picker-target-label">
          {topics.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={t.id === liveTarget}
              className={`choice${t.id === liveTarget ? ' selected' : ''}${t.favorite ? ' has-star' : ''}`}
              onClick={() => chooseTopic(t.id)}
              disabled={busy}
            >
              {/* お気に入りのトピックは文字の前に★（12px。v33 追補7） */}
              {t.id === liveTarget && <Icon name="check" size={12} className="choice-check" />}
              {t.favorite && <PinMark size={12} />}
              {t.name}
            </button>
          ))}
        </div>
        {liveTarget && anyCandidate && (
          <label className="search-box picker-filter">
            <span className="search-box-icon">
              <Icon name="search" size={16} />
            </span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="タイトルで絞り込む"
              aria-label="タイトルで絞り込む"
              enterKeyHint="search"
            />
          </label>
        )}
      </div>

      <div className="picker-body">
        {!liveTarget ? (
          <p className="picker-empty">追加先のトピックを選んでください</p>
        ) : !anyCandidate ? (
          <p className="picker-empty">追加できるソースがありません</p>
        ) : groups.length === 0 ? (
          <p className="picker-empty">見つかりませんでした</p>
        ) : (
          groups.map((g) => (
            <section key={g.themeId ?? 'orphans'} className="picker-group">
              <h3 className="picker-group-title">
                {/* テーマは色の点（10px）、未所属は受け箱のアイコン（14px） */}
                {g.themeId === null ? (
                  <Icon name="inbox" size={14} />
                ) : (
                  <span className="picker-group-dot" style={themeStyle(data.themes.find((t) => t.id === g.themeId)?.color ?? '')} />
                )}
                {g.label}
                {/* お気に入りのテーマはグループ名のすぐ右に★（12px。v34 追補7の直し）。未所属のグループには付けない */}
                {g.themeId !== null && data.themes.find((t) => t.id === g.themeId)?.favorite && <PinMark size={12} />}
              </h3>
              <ul className="picker-list">
                {g.rows.map(({ source, topicNames }) => {
                  const on = liveChecked.includes(source.id)
                  const single = hasManyEntrances(data, source.id) ? null : entrancesOfSource(data, source.id)[0]
                  return (
                    <li key={source.id}>
                      <label className={`picker-row${on ? ' checked' : ''}`}>
                        <input type="checkbox" checked={on} onChange={() => toggle(source.id)} disabled={busy} />
                        {single ? <KindIcon kind={single.kind} /> : <MultiEntranceIcon />}
                        <span className="picker-row-body">
                          <span className="picker-row-title">{source.title}</span>
                          {topicNames.length > 0 && (
                            <span className="source-topics">
                              {topicNames.map((name, i) => (
                                <span key={i} className="topic-chip">
                                  {name}
                                </span>
                              ))}
                            </span>
                          )}
                        </span>
                        <StatusLabel status={source.status} />
                      </label>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))
        )}
      </div>

      <div className="picker-actions">
        {error && <p className="form-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" onClick={onClose} disabled={busy}>
            キャンセル
          </button>
          <button type="button" className="primary" onClick={() => void submit()} disabled={busy || liveChecked.length === 0}>
            {liveChecked.length}件を追加
          </button>
          {busy && (
            <span className="saving" role="status">
              保存中…
            </span>
          )}
        </div>
      </div>
    </Modal>
  )
}
