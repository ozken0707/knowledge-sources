import { useState } from 'react'
import { Icon, PinMark } from '../components/Icons'
import { SourceRow } from '../components/SourceRow'
import { useLoadedData } from '../data/DataContext'
import { inProgressGroups } from '../lib/sourceViews'
import { themeStyle } from '../lib/themeColors'

/**
 * In Progress のソース（v30。Muse の仕様書 v9 16.2。v35 で 18.2 の形に変えた。Figma「追補8-In Progressのソース（テーマ見出し）-PC／SP」）。
 * 検索結果と同じく、テーマごとの見出し（お気に入りが先・辞書順、お気に入りには★）の下に行を並べる。グループの中はタイトルの辞書順。
 * 行は 種類アイコン＋タイトル＋トピック名のラベル（そのテーマの中での所属。複数なら全部）＋状態のプルダウン＋⋮。「テーマ › トピック」の文字は出さない。
 * 複数のテーマに属するソースはそれぞれのグループに出る（同じテーマの中では1行）。未所属は最後に「未所属」の見出しでまとめ、ラベルは付けない。
 * 見出しの件数はソースの数（重複は数えない）。グループの見出しの件数はそのグループの行の数（Figma のとおり）。
 * この画面で状態を In Progress 以外に変えた行は、すぐには消さず薄くして残し（状態の表示だけ元の濃さ）、画面を開き直したときに消す。
 * 複数グループに出ているソースは、すべての行が薄くなる（どの行も同じソースの状態で決まるため）
 */
export function InProgressPage() {
  const data = useLoadedData()
  // 画面を開いた時点で In Progress だったソース。開いている間は、状態が変わっても行を残す
  const [openedWith] = useState(() => new Set(data.sources.filter((s) => s.status === 'using').map((s) => s.id)))
  const sources = data.sources.filter((s) => s.status === 'using' || openedWith.has(s.id))
  const groups = inProgressGroups(data, sources)

  return (
    <main className="theme-page progress-page">
      <div className="theme-head plain">
        {/* 見出しの前に状態色の点（トップのリンクと同じ見せ方。v32） */}
        {/* 藍の淡い地の角丸 24px の中に時計 14px → 10px → 題名、件数は数字だけ（Figma「試作-In Progress のソース」） */}
        <h1 className="theme-title page-icon-title">
          <span className="page-title-icon progress-icon" aria-hidden="true">
            <Icon name="statusProgress" size={14} />
          </span>
          In Progress のソース
        </h1>
        <span className="count num" aria-label={`${sources.length}件`}>
          {sources.length}
        </span>
      </div>
      {sources.length > 0 && <p className="page-lead">状態を変えたソースは、この画面を開き直すまで薄く残ります。</p>}
      {sources.length === 0 ? (
        <p className="empty">In Progress のソースはありません。</p>
      ) : (
        groups.map(({ theme, rows }) => (
          <section
            key={theme?.id ?? 'orphans'}
            className={`progress-group${theme ? '' : ' is-orphans'}`}
            style={theme ? themeStyle(theme.color) : undefined}
          >
            <h2 className="progress-group-title">
              {theme ? <span className="group-square" aria-hidden="true" /> : <Icon name="inbox" size={14} className="group-inbox" />}
              <span className="progress-group-name">{theme ? theme.name : '未所属'}</span>
              {theme?.favorite && <PinMark size={14} />}
              <span className="count num" aria-label={`${rows.length}件`}>
                {rows.length}
              </span>
            </h2>
            <ul className="source-list">
              {rows.map(({ source, topics }) => (
                <SourceRow
                  key={source.id}
                  source={source}
                  topicNames={topics.map((t) => t.name)}
                  // 「⋮」は検索結果の行と同じ（「トピックから外す」はこのテーマの中の所属で決める）。未所属は 編集／トピックに入れる／ソースを削除
                  menu={theme ? { kind: 'memberships', topics } : { kind: 'orphan' }}
                  faded={source.status !== 'using'}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </main>
  )
}
