import { useRef, useState } from 'react'
import { ContinueCards } from '../components/ContinueCards'
import { EmptyState } from '../components/EmptyState'
import { Fab } from '../components/Fab'
import { FilterField } from '../components/FilterField'
import { Icon, PinMark } from '../components/Icons'
import { ImportData, type ImportDataHandle } from '../components/ImportData'
import { SourceForm } from '../components/SourceForm'
import { ThemeForm } from '../components/ThemeForm'
import { useLoadedData } from '../data/DataContext'
import { markCardTransition, paths } from '../lib/router'
import { filterThemes } from '../lib/search'
import { orphanSources, sortedThemes, themeCounts, topicsOfThemeByName } from '../lib/selectors'
import { themeStyle } from '../lib/themeColors'
import type { DataFile, Theme } from '../lib/types'

type ModalState = { kind: 'addTheme' } | { kind: 'addSource' } | null

/**
 * トップ画面（Muse の仕様書 v16 5.1。Figma「試作-トップ」「試作-スマホのトップ」が正）。
 * 上から「続きから」→ 見出し「テーマ」と藍の「ソースを追加」→ 絞り込み欄 → テーマごとのまとまり（ピン留めが先、その中と残りは辞書順）
 * → 未所属があれば「どのテーマにも入っていないソース n件 振り分ける」。右上の「＋」とテーマの「⋮」は置かない（テーマの「⋮」はテーマ画面の題名の右）
 */
export function TopPage() {
  const data = useLoadedData()
  const [modal, setModal] = useState<ModalState>(null)
  const importer = useRef<ImportDataHandle>(null)
  // 絞り込み欄はテーマのまとまりだけに当てる（「続きから」とサイドバーは絞り込まない。12.1）
  const [filter, setFilter] = useState('')
  const allThemes = sortedThemes(data)
  const themes = filterThemes(allThemes, filter)
  const orphans = orphanSources(data)

  return (
    <main className={allThemes.length > 0 ? 'top-page has-fab' : 'top-page'}>
      {allThemes.length === 0 ? (
        // 中央に藍の「テーマを追加」と「JSONを取り込む」（v16 5.1。Figma「試作-テーマが空のトップ」）
        <EmptyState
          variant="top"
          icon={<Icon name="layers30" size={30} />}
          title="テーマがまだありません"
          actions={
            <>
              <button type="button" className="accent-button" onClick={() => setModal({ kind: 'addTheme' })}>
                <Icon name="plusWhite" size={16} />
                テーマを追加
              </button>
              <button type="button" className="ghost-button" onClick={() => importer.current?.open()}>
                <Icon name="upload" size={16} />
                JSONを取り込む
              </button>
            </>
          }
        >
          テーマは「機械学習・深層学習」や「語学」のような大きな分類です。最初の1つを作ると、その中にトピックとソースを入れられます。
        </EmptyState>
      ) : (
        <>
          <ContinueCards />
          <div className="top-head">
            <h1 className="top-title">テーマ</h1>
            {/* スマホは右下の丸い「＋」（単位7）からソースの追加を開くので、ここには出さない */}
            <button type="button" className="accent-button top-add" onClick={() => setModal({ kind: 'addSource' })}>
              <Icon name="plusWhite" size={16} />
              ソースを追加
            </button>
          </div>
          <FilterField
            className={`top-filter${filter && themes.length === 0 ? ' no-match' : ''}`}
            value={filter}
            onChange={setFilter}
            label="テーマ名で絞り込む"
          />
          {themes.length === 0 ? (
            // 合うテーマが無いとき（5.1・12.1。Figma「試作-トップの絞り込み（合うテーマが無い）」）。未所属の行は残す
            <div className="top-no-match">
              <p className="top-no-match-title">「{filter.trim()}」に合うテーマはありません</p>
              <p className="top-no-match-hint">テーマ名だけで絞り込んでいます。</p>
              {/* 主ボタンで、同じ語を入れた検索画面を開く。その下に文字ボタン（Muse の仕様書 v17 5.1・12.1） */}
              <a className="button primary top-no-match-search" href={paths.searchFor(filter.trim())}>
                「{filter.trim()}」でソースを検索
              </a>
              <button type="button" className="text-link" onClick={() => setFilter('')}>
                絞り込みを消す
              </button>
            </div>
          ) : (
            <ul className="theme-cards">
              {themes.map((theme) => (
                <li key={theme.id}>
                  <ThemeCard data={data} theme={theme} />
                </li>
              ))}
            </ul>
          )}
          {orphans.length > 0 && (
            <a className="orphan-row" href={paths.orphans}>
              <Icon name="inbox15" size={15} />
              <span className="orphan-row-text">
                どのテーマにも入っていないソース<span className="num">{orphans.length}件</span>
              </span>
              <span className="orphan-row-action">振り分ける</span>
            </a>
          )}
        </>
      )}

      {/* スマホの丸い「＋」はソースの追加をそのまま開く（v16 5.2・20.3） */}
      {allThemes.length > 0 && <Fab label="ソースを追加" onClick={() => setModal({ kind: 'addSource' })} />}
      <ImportData ref={importer} />
      {modal?.kind === 'addTheme' && <ThemeForm mode="add" onClose={() => setModal(null)} />}
      {modal?.kind === 'addSource' && <SourceForm onClose={() => setModal(null)} />}
    </main>
  )
}

/**
 * テーマのまとまり（Figma「試作-トップ」の ks-card）。地はテーマの淡い色。
 * 名前（ピン留めならすぐ右にピン）・ソース数・トピック名のタグ・進行中の数（0件なら「進行中なし」）。押すとテーマ画面へ
 */
function ThemeCard({ data, theme }: { data: DataFile; theme: Theme }) {
  const counts = themeCounts(data, theme.id)
  const topics = topicsOfThemeByName(data, theme.id)
  const topicIds = new Set(topics.map((t) => t.id))
  const sourceIds = new Set(data.sourceTopics.filter((st) => topicIds.has(st.topicId)).map((st) => st.sourceId))
  const inProgress = data.sources.filter((s) => sourceIds.has(s.id) && s.status === 'using').length
  return (
    <a
      className="theme-card"
      href={paths.theme(theme.id)}
      style={themeStyle(theme.color)}
      data-theme-id={theme.id}
      // 押したカードから見出し帯へ広がる動き（v18 21.8。src/lib/router.ts）
      onClick={(e) => {
        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) markCardTransition(theme.id)
      }}
    >
      <span className="theme-card-head">
        <span className="theme-name">
          {theme.name}
          {theme.favorite && <PinMark size={16} />}
        </span>
        {/* スマホは進行中の数をここに（「進行中 1」「ソース 14」の並び。Muse の仕様書 v18 21.4） */}
        {inProgress > 0 && (
          <span className="theme-card-progress sp-only">
            進行中<span className="num">{inProgress}</span>
          </span>
        )}
        {/* 何の数かを書く所は「ソース 8」の形（PC もスマホも。v18 21.4） */}
        <span className="theme-card-count">
          ソース<span className="num">{counts.sources}</span>
        </span>
      </span>
      {topics.length > 0 && (
        <span className="theme-card-topics">
          {topics.map((t) => (
            <span key={t.id} className="theme-card-topic">
              {t.name}
            </span>
          ))}
        </span>
      )}
      <span className="theme-card-foot pc-only">
        {inProgress > 0 ? (
          <span className="theme-card-progress">
            <Icon name="clock12" size={12} />
            進行中<span className="num">{inProgress}</span>
          </span>
        ) : (
          '進行中なし'
        )}
      </span>
    </a>
  )
}
