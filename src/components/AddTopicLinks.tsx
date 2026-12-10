import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ThemeForm } from './ThemeForm'
import { TopicForm } from './TopicForm'

/**
 * トピックを選ぶ欄の末尾の「＋ トピックを追加」「＋ テーマを追加」（v35。Muse の仕様書 v9 18.1。
 * Figma「追補8-フォームのトピック選択欄にリンク」「追補8-トピックに入れる（＋ トピックを追加付き）」）。
 * ソースの追加・編集フォームと「トピックに入れる」で使う。開いたフォームは閉じずに、その上に小さいモーダルを重ねる。
 * - 「＋ トピックを追加」: テーマのチップ＋名前（TopicForm）。テーマの初期選択は呼び出し側が決める（initialThemeId）
 * - 「＋ テーマを追加」: 名前と色（ThemeForm）。作ったら、そのテーマを選んだ状態で「トピックを追加」を続けて開く。
 *   そこでキャンセルすると元のフォームに戻る（テーマは残る）
 * 作ったものはその場で保存する（呼び出し側のフォームの入力には触れない）。作ったトピックは onTopicCreated で知らせる。
 * 小さいモーダルは body の直下に出す（フォームの中にフォームを入れないため。送信のイベントは各フォームで止める）
 */
export function AddTopicLinks({
  initialThemeId,
  onTopicCreated,
  disabled = false,
}: {
  initialThemeId: () => string | null
  onTopicCreated: (topicId: string) => void
  disabled?: boolean
}) {
  const [open, setOpen] = useState<{ kind: 'topic'; themeId: string | null; afterTheme: boolean } | { kind: 'theme' } | null>(null)
  const themeLink = useRef<HTMLButtonElement>(null)
  return (
    <>
      <div className="add-links">
        <button type="button" className="add-entrance" disabled={disabled} onClick={() => setOpen({ kind: 'topic', themeId: initialThemeId(), afterTheme: false })}>
          ＋ トピックを追加
        </button>
        <button type="button" className="add-entrance" ref={themeLink} disabled={disabled} onClick={() => setOpen({ kind: 'theme' })}>
          ＋ テーマを追加
        </button>
      </div>
      {open?.kind === 'topic' &&
        createPortal(
          <TopicForm
            defaultThemeId={open.themeId}
            onClose={() => setOpen(null)}
            onCreated={onTopicCreated}
            // 「テーマを追加」から続けて開いたときは、閉じたら「＋ テーマを追加」へフォーカスを戻す（開いた元のモーダルはもう無いため）
            returnFocus={open.afterTheme ? () => themeLink.current : undefined}
          />,
          document.body,
        )}
      {open?.kind === 'theme' &&
        createPortal(
          <ThemeForm
            mode="add"
            onClose={() => setOpen((o) => (o?.kind === 'theme' ? null : o))}
            onCreated={(themeId) => setOpen({ kind: 'topic', themeId, afterTheme: true })}
          />,
          document.body,
        )}
    </>
  )
}
