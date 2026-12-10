import { useState } from 'react'
import { useData, useLoadedData } from '../data/DataContext'
import { sortedThemes, topicsOfTheme } from '../lib/selectors'
import { initialThemeForNewTopic } from '../lib/sourceViews'
import type { Source } from '../lib/types'
import { AddTopicLinks } from './AddTopicLinks'
import { errorText } from './errorText'
import { FavoriteStar } from './Icons'
import { FormActions, Modal } from './Modal'

/**
 * 未所属のソースをトピックに入れる（v30。Muse の仕様書 v9 15.3。Figma「関連1-トピックに入れる-PC／SP」）。
 * 見出しの下にソース名、テーマ別にトピックのチップを並べて複数選ぶ（ソースのフォームのトピック選択と同じ形）。
 * 「入れる」は1つも選んでいないときは押せない。入れたら閉じ、画面下に「（トピック名）に入れました／元に戻す」（DataContext の linkTopics）。
 * チップの下に「＋ トピックを追加」「＋ テーマを追加」（v35。Muse の仕様書 v9 18.1。Figma「追補8-トピックに入れる（＋ トピックを追加付き）」）。
 * 作ったトピックは、入れる先として選んだ状態で戻る
 */
export function InsertTopicsModal({ source, onClose }: { source: Source; onClose: () => void }) {
  const data = useLoadedData()
  const { linkTopics } = useData()
  const [topicIds, setTopicIds] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const live = topicIds.filter((id) => data.topics.some((t) => t.id === id))
  const toggle = (id: string) => setTopicIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))

  const submit = async () => {
    if (live.length === 0) return
    setBusy(true)
    setError(null)
    try {
      await linkTopics(source.id, live)
      onClose()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  return (
    <Modal title="トピックに入れる" onClose={busy ? () => {} : onClose} className="insert-modal">
      <p className="modal-subject">「{source.title}」</p>
      <fieldset className="field">
        <legend className="field-label">入れるトピック（複数選べます）</legend>
        {data.topics.length > 0 ? (
          <div className="topic-choices">
            {sortedThemes(data).map((theme) => {
              const topics = topicsOfTheme(data, theme.id)
              if (topics.length === 0) return null
              return (
                <div key={theme.id} className="topic-group">
                  <div className="topic-group-name">
                    <span className="mini-bar" style={{ background: theme.color }} aria-hidden="true" />
                    {theme.name}
                    {/* お気に入りのテーマは見出しの名前のすぐ右に★（12px。v34 追補7の直し） */}
                    {theme.favorite && <FavoriteStar size={12} />}
                  </div>
                  <div className="choices">
                    {topics.map((t) => {
                      const on = live.includes(t.id)
                      return (
                        <button
                          key={t.id}
                          type="button"
                          className={`choice${on ? ' selected' : ''}${t.favorite ? ' has-star' : ''}`}
                          aria-pressed={on}
                          onClick={() => toggle(t.id)}
                        >
                          {/* お気に入りのトピックは文字の前に★（12px。v33 追補7） */}
                          {t.favorite && <FavoriteStar size={12} />}
                          {t.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <p className="topic-choices-empty">トピックがまだありません</p>
        )}
        <AddTopicLinks
          initialThemeId={() => initialThemeForNewTopic(data, undefined, live)}
          onTopicCreated={(id) => setTopicIds((ids) => (ids.includes(id) ? ids : [...ids, id]))}
          disabled={busy}
        />
      </fieldset>
      {error && <p className="form-error">{error}</p>}
      <FormActions busy={busy} onCancel={onClose} submitType="button" onSubmit={() => void submit()} submitLabel="入れる" submitDisabled={live.length === 0} />
    </Modal>
  )
}
