import { Icon } from '../components/Icons'
import { SourceRow } from '../components/SourceRow'
import { useLoadedData } from '../data/DataContext'
import { orphanSources } from '../lib/selectors'

/** 未所属のソースの一覧（仕様書 3.3・5.1。画面案 D-未所属）。行の表示と操作はテーマ画面と同じ */
export function OrphansPage() {
  const data = useLoadedData()
  const sources = orphanSources(data)

  return (
    <main className="theme-page">
      {/* 「← テーマへ」は v12 で廃止（移動はサイドバー・ドロワーとヘッダーのアプリ名から） */}
      <div className="theme-head plain">
        {/* 受け箱のアイコン 22px → 10px → 題名、件数は数字だけ（Figma「試作-未所属」） */}
        <h1 className="theme-title page-icon-title">
          <Icon name="inbox" size={22} className="page-title-icon plain-icon" />
          未所属のソース
        </h1>
        <span className="count num" aria-label={`${sources.length}件`}>
          {sources.length}
        </span>
      </div>
      <p className="page-lead">どのトピックにも入っていないソースです。「トピックに入れる」から、入れる先のトピックを選べます。</p>
      {sources.length === 0 ? (
        <p className="empty">未所属のソースはありません。</p>
      ) : (
        <>
          {/* 行は破線の枠の中に並べる（まだ置き場が決まっていない印）。下に共有から入ることの補足 */}
          <ul className="source-list orphan-list">
            {sources.map((s) => (
              <SourceRow key={s.id} source={s} menu={{ kind: 'orphan' }} />
            ))}
          </ul>
          <p className="page-foot">共有メニューから追加したソースは、まずここに入ります。</p>
        </>
      )}
    </main>
  )
}
