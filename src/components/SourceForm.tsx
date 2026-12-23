import { useRef, useState, type FormEvent } from 'react'
import { useData, useLoadedData } from '../data/DataContext'
import { currentSourceInput, OperationError, type SourceInput } from '../data/operations'
import {
  changeDraftDestination,
  checkDrafts,
  draftFromEntrance,
  emptyDraft,
  pickDraftFromDrive,
  type DraftErrors,
  type EntranceDraft,
} from '../lib/entranceDraft'
import { entrancesOfSource, sortedThemes, topicIdsOfSource, topicsOfTheme } from '../lib/selectors'
import { initialThemeForNewTopic, locationLabel, sameDestinationSources } from '../lib/sourceViews'
import { KIND_LABELS, SOURCE_KINDS, STATUS_CHOICES, STATUS_LABELS, type Source, type SourceKind, type SourceStatus } from '../lib/types'
import { AddTopicLinks } from './AddTopicLinks'
import { errorText } from './errorText'
import { Icon, PinMark } from './Icons'
import { KindIcon } from './KindIcon'
import { InsertTopicsModal } from './InsertTopicsModal'
import { FieldError, FormActions, FormBanner, Modal } from './Modal'

type Field = 'title' | 'topicIds' | 'status'
type Errors = Partial<Record<Field | 'form', string>> & { entrances?: Record<string, DraftErrors> }

/** 選択肢を丸い札で並べる（画面案 D-ソース追加） */
function Chip({
  selected,
  favorite = false,
  kind,
  onClick,
  children,
}: {
  selected: boolean
  favorite?: boolean
  /** 種類のチップ（Figma: 種類のアイコン 14px → 5px → 12px、選ぶと 地 #EEF0FB・文字 #4650B8 Medium） */
  kind?: SourceKind
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      className={`choice${kind ? ' kind-choice' : ''}${selected ? ' selected' : ''}${favorite ? ' has-star' : ''}`}
      aria-pressed={selected}
      onClick={onClick}
    >
      {/* 選んだチップは先頭にチェック。種類のチップではアイコンの代わりにチェック（Muse の仕様書 v17。v40） */}
      {selected ? <Icon name="check" size={12} className="choice-check" /> : kind && <KindIcon kind={kind} size={14} decorative />}
      {/* ピン留めのトピックは文字の前にピン（12px。v33 追補7） */}
      {favorite && <PinMark size={12} />}
      {children}
    </button>
  )
}

/**
 * ソースの追加・編集（仕様書 v14 5.3。画面案 D-ソース追加）。source を渡すと編集。
 * 所属トピックはテーマ名付きで一覧し、並びは辞書順（テーマ名→トピック名）。テーマ画面から開いたとき（contextThemeId）は
 * そのテーマを先頭に出し、そのテーマのトピックが1つだけならそれを初期選択する（2026-12-04 本人決定）。
 * 窓口（v25 13.5）: 窓口が1つの間は 行き先（＋GoogleDriveから選ぶ）→ 種類 →「＋ 窓口を追加」で、名前の欄は出さない（内部で初期値を持つ）。
 * 2つ目を足した時点で、窓口ごとの枠に「名前＋×」「行き先」「GoogleDriveから選ぶ」「種類」を出す（並びは作った順）。
 * 1つに戻ったら名前の欄は隠すが値は保つ。名前と種類は行き先から初期値を作り、本人が直したらそのまま（src/lib/entranceDraft.ts）。
 * トピック選択欄の末尾に「＋ トピックを追加」「＋ テーマを追加」（v35。Muse の仕様書 v9 18.1）。フォームは閉じずに小さいモーダルを重ね、
 * 作ったトピックは選んだ状態で戻る（既存の選択に加わる）。トピックが1件も無いときにフォームを閉じてトピック作成へ誘導する流れは、これに置き換えた。
 * フォームを開いている間に読み直しが起きても入力と選択は保つ。選んでいたトピックが別の端末で消えていたら選択を外し、1行で知らせる
 */
export function SourceForm({
  source,
  contextThemeId,
  initialTopicId,
  initial,
  notice,
  onClose,
}: {
  source?: Source
  /** 追加を開いた画面のテーマ（テーマ画面から開いたとき） */
  contextThemeId?: string
  /** このトピックを選んだ状態で開く（トピックの「⋮」・0件のトピックの入口の「ソースを追加」。v30 15.1・15.5） */
  initialTopicId?: string
  /** 最初から入れておくタイトルと行き先（共有から開いたとき。v30 16.1）。種類と窓口名は行き先から初期値を作る */
  initial?: { title: string; destination: string }
  /** フォームの上に小さく出す知らせ（共有から開いたとき。v30 16.1） */
  notice?: string
  onClose: () => void
}) {
  const data = useLoadedData()
  const { save, pickDriveItem, addLinks } = useData()
  const [title, setTitle] = useState(source?.title ?? initial?.title ?? '')
  const keySeq = useRef(0)
  const newKey = () => `new-${++keySeq.current}`
  const [drafts, setDrafts] = useState<EntranceDraft[]>(() =>
    source
      ? entrancesOfSource(data, source.id).map(draftFromEntrance)
      : [initial?.destination ? changeDraftDestination(emptyDraft('new-0'), initial.destination) : emptyDraft('new-0')],
  )
  // Drive の選択画面を開いている窓口
  const [picking, setPicking] = useState<string | null>(null)
  const [topicIds, setTopicIds] = useState<string[]>(() => {
    if (source) return topicIdsOfSource(data, source.id)
    if (initialTopicId) return [initialTopicId]
    // 共有から開いたときは未選択（どのテーマか分からないため。16.1）
    if (initial) return []
    const own = contextThemeId ? topicsOfTheme(data, contextThemeId) : []
    return own.length === 1 ? [own[0].id] : []
  })
  const [status, setStatus] = useState<SourceStatus>(source?.status ?? 'unused')
  const [memo, setMemo] = useState(source?.memo ?? '')
  // 編集: フォームを開いた時点の値。保存のときは、ここから変えた項目だけを最新に当てる（急ぎ4点 2。
  // 開いている間にほかの端末や Muse がほかの項目を変えても、上書きしない）
  const [before] = useState<SourceInput | null>(() =>
    source && data.sources.some((s) => s.id === source.id) ? currentSourceInput(data, source.id) : null,
  )
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  // 同じ行き先の知らせで「既存のソースを使う」を押したが、トピックを選んでいなかったとき: そのソースのトピック選び（v40）
  const [pickFor, setPickFor] = useState<string | null>(null)
  // 選んでいたトピックが見つからなくなった（別の端末で削除など）。選択から外して知らせる（v35 18.1）
  // 知らせにトピック名を出すため、開いた時点の名前を控える（Figma「試作-選んでいたトピックが消えたフォーム」）
  const [topicNames] = useState(() => new Map(data.topics.map((t) => [t.id, t.name])))
  const [lostTopics, setLostTopics] = useState<string[] | null>(null)
  if (topicIds.some((id) => !data.topics.some((t) => t.id === id))) {
    const lost = topicIds.filter((id) => !data.topics.some((t) => t.id === id))
    setTopicIds(topicIds.filter((id) => data.topics.some((t) => t.id === id)))
    setLostTopics(lost.map((id) => topicNames.get(id)).filter((n): n is string => !!n))
  }

  const hasTopics = data.topics.length > 0
  const themes = sortedThemes(data)
  const orderedThemes = contextThemeId
    ? [...themes.filter((t) => t.id === contextThemeId), ...themes.filter((t) => t.id !== contextThemeId)]
    : themes

  const updateDraft = (key: string, fn: (d: EntranceDraft) => EntranceDraft) =>
    setDrafts((ds) => ds.map((d) => (d.key === key ? fn(d) : d)))
  const clearEntranceError = (key: string, field: keyof DraftErrors) =>
    setErrors((e) => (e.entrances?.[key]?.[field] ? { ...e, entrances: { ...e.entrances, [key]: { ...e.entrances[key], [field]: undefined } } } : e))

  const pickFromDrive = async (key: string) => {
    if (!pickDriveItem) return
    setPicking(key)
    clearEntranceError(key, 'destination')
    try {
      const item = await pickDriveItem()
      if (!item) return
      // 行き先と、名前の初期値（選んだファイル・フォルダの名前）を入れる。ソースのタイトルは自動で入れない（本人が指定する）
      updateDraft(key, (d) => pickDraftFromDrive(d, item))
    } catch (err) {
      // まだ保存していないので、保存の失敗の文（errorText）は使わない
      const text = `選べませんでした。${err instanceof Error ? err.message : String(err)}`
      setErrors((e) => ({ ...e, entrances: { ...e.entrances, [key]: { ...e.entrances?.[key], destination: text } } }))
    } finally {
      setPicking(null)
    }
  }

  const addEntrance = () => setDrafts((ds) => [...ds, emptyDraft(newKey())])
  const removeEntrance = (key: string) => setDrafts((ds) => (ds.length > 1 ? ds.filter((d) => d.key !== key) : ds))

  const toggleTopic = (id: string) => {
    setTopicIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
    setLostTopics(null)
  }
  // フォームの中で作ったトピックは、選んだ状態にする（既存の選択に加わる）
  const addCreatedTopic = (id: string) => {
    setTopicIds((ids) => (ids.includes(id) ? ids : [...ids, id]))
    setLostTopics(null)
    setErrors((e) => (e.topicIds ? { ...e, topicIds: undefined } : e))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    // 足りない項目をすべてフォーム内に出す
    const missing: Errors = {}
    if (!title.trim()) missing.title = 'タイトルを入力してください'
    const entranceErrors = checkDrafts(drafts)
    if (Object.keys(entranceErrors).length) missing.entrances = entranceErrors
    if (topicIds.length === 0) missing.topicIds = 'トピックを1つ以上選んでください'
    if (Object.keys(missing).length) return setErrors(missing)

    // 行き先が空の窓口は捨てる（v25 13.5）。窓口が1つなら名前は内部の値（空なら保存のときに行き先から初期値を作る）
    const entrances = drafts
      .filter((d) => d.destination.trim() !== '')
      .map((d) => ({ id: d.id, name: d.name, destination: d.destination, kind: d.kind as SourceKind }))
    const input = { title, memo: memo || null, status, topicIds, entrances }
    setBusy(true)
    setErrors({})
    try {
      await save((repo) => (source ? repo.updateSource(source.id, input, before ?? undefined) : repo.addSource(input)))
      onClose()
    } catch (err) {
      // 失敗しても入力は消さない。「保存できませんでした」と理由を短く出す
      const field = err instanceof OperationError ? err.field : null
      const formField = field === 'title' || field === 'topicIds' || field === 'status' ? field : null
      setErrors(formField ? { [formField]: (err as Error).message, form: errorText(err) } : { form: errorText(err) })
      setBusy(false)
    }
  }

  const multi = drafts.length >= 2

  /**
   * 同じ行き先のソースがあるときの知らせ（Muse の仕様書 v17 15.4。Figma「試作-共有から開いたフォーム」）。行き先の欄の下に出す。保存は止めない。
   * 「既存のソースを使う」はいつでも押せる。トピックを選んでいれば、新規作成（編集）はやめて既存のソースをそのトピックに追加し、フォームを閉じる（追加された行は光る）。
   * 選んでいなければ「トピックに入れる」と同じ画面を開き、選んだトピックに入れたらフォームも閉じる
   */
  const addToSelected = async (existingId: string) => {
    setBusy(true)
    setErrors({})
    try {
      await addLinks(topicIds.map((topicId) => ({ sourceId: existingId, topicId })))
      onClose()
    } catch (err) {
      setErrors({ form: errorText(err) })
      setBusy(false)
    }
  }
  const sameDestination = (d: EntranceDraft) => {
    const matches = sameDestinationSources(data, d.destination, source?.id)
    if (matches.length === 0) return null
    return (
      <div className="same-destination" role="status">
        {matches.map((m) => (
          <div key={m.id} className="same-destination-item">
            <div className="same-destination-text">
              <p className="same-destination-title">同じ行き先のソースがあります</p>
              <p className="same-destination-source">
                「{m.title}」（{locationLabel(data, m.id)}）
              </p>
              <p className="same-destination-note">別のソースとして残すなら、このまま保存できます</p>
            </div>
            <div className="same-destination-action">
              <button
                type="button"
                className="same-destination-button"
                disabled={busy}
                onClick={() => (topicIds.length > 0 ? void addToSelected(m.id) : setPickFor(m.id))}
              >
                既存のソースを使う
              </button>
              <span className="same-destination-hint">押すとトピックを選べます</span>
            </div>
          </div>
        ))}
      </div>
    )
  }

  /** 窓口の 行き先・GoogleDriveから選ぶ・種類（窓口1つのときはフォームの欄として、2つ以上では枠の中に出す） */
  const entranceFields = (d: EntranceDraft) => {
    const err = errors.entrances?.[d.key] ?? {}
    return (
      <>
        <div className="field">
          <label className="field-label" htmlFor={`destination-${d.key}`}>
            行き先
          </label>
          {/* 行き先の欄の右に「GoogleDriveから選ぶ」（Figma「試作-ソースの追加フォーム」。スマホは欄の下） */}
          <div className="destination-row">
            <input
              id={`destination-${d.key}`}
              value={d.destination}
              onChange={(e) => {
                updateDraft(d.key, (x) => changeDraftDestination(x, e.target.value))
                clearEntranceError(d.key, 'destination')
              }}
              placeholder="URL やパス"
              aria-invalid={!!err.destination}
            />
          {/* API キーなどが無いときは出さない（v14 5.3） */}
          {pickDriveItem && (
            <button
              type="button"
              className="drive-pick-button"
              onClick={() => void pickFromDrive(d.key)}
              disabled={picking !== null || busy}
            >
              <Icon name="cloud" size={16} />
              {picking === d.key ? '開いています…' : 'GoogleDriveから選ぶ'}
            </button>
          )}
          </div>
          {err.destination && <FieldError>{err.destination}</FieldError>}
          {sameDestination(d)}
        </div>

        <fieldset className="field">
          <legend className="field-label">
            種類<span className="field-note">（行き先から推定）</span>
          </legend>
          <div className="choices">
            {SOURCE_KINDS.map((k) => (
              <Chip
                key={k}
                kind={k}
                selected={d.kind === k}
                onClick={() => {
                  updateDraft(d.key, (x) => ({ ...x, kind: k }))
                  clearEntranceError(d.key, 'kind')
                }}
              >
                {KIND_LABELS[k]}
              </Chip>
            ))}
          </div>
          {err.kind && <FieldError>{err.kind}</FieldError>}
        </fieldset>
      </>
    )
  }

  return (
    <Modal title={source ? 'ソースを編集' : 'ソースを追加'} onClose={busy ? () => {} : onClose} className="source-form" sheet>
      <form onSubmit={submit} noValidate>
        {/* 保存の失敗・トピックが消えた知らせは、フォームのいちばん上の帯（Figma「試作-フォームの保存失敗」ほか） */}
        {errors.form && <FormBanner tone="danger">{errors.form}</FormBanner>}
        {lostTopics && (
          <FormBanner tone="warning">
            {lostTopics.length > 0
              ? `選んでいたトピック${lostTopics.map((n) => `「${n}」`).join('')}が、ほかの端末で削除されました。選び直してから保存してください。`
              : '選んでいたトピックが、ほかの端末で削除されました。選び直してから保存してください。'}
          </FormBanner>
        )}
        {notice && <p className="form-notice">{notice}</p>}
        <label className="field">
          <span className="field-label">タイトル</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="ソースのタイトル"
            autoFocus
            aria-invalid={!!errors.title}
          />
          {errors.title && <FieldError>{errors.title}</FieldError>}
        </label>

        {multi ? (
          // 窓口が2つ以上: 窓口ごとの枠（Figma「複数窓口-フォーム-窓口2つ以上」）
          <div className="field entrances">
            <span className="field-label">
              窓口<span className="field-note">（作った順）</span>
            </span>
            {drafts.map((d) => (
              <div key={d.key} className="entrance-box">
                <div className="entrance-name-row">
                  <label className="field">
                    <span className="field-label">名前</span>
                    <input
                      value={d.name}
                      onChange={(e) => {
                        updateDraft(d.key, (x) => ({ ...x, name: e.target.value }))
                        clearEntranceError(d.key, 'name')
                      }}
                      placeholder="窓口の名前"
                      aria-invalid={!!errors.entrances?.[d.key]?.name}
                    />
                    {errors.entrances?.[d.key]?.name && <FieldError>{errors.entrances[d.key].name}</FieldError>}
                  </label>
                  <button
                    type="button"
                    className="entrance-remove"
                    aria-label={`窓口「${d.name || d.destination || '名前なし'}」を削除`}
                    title="この窓口を削除"
                    onClick={() => removeEntrance(d.key)}
                  >
                    <CloseIcon />
                  </button>
                </div>
                {entranceFields(d)}
              </div>
            ))}
            <AddEntranceButton onClick={addEntrance} />
          </div>
        ) : (
          // 窓口が1つ: 行き先 → 種類 →「＋ 窓口を追加」。名前の欄は出さない（Figma「複数窓口-フォーム-窓口1つ」）
          <>
            {entranceFields(drafts[0])}
            <div className="field">
              <AddEntranceButton onClick={addEntrance} />
            </div>
          </>
        )}

        <fieldset className="field">
          <legend className="field-label">トピック（複数選べます）</legend>
          {hasTopics ? (
            <div className="topic-choices">
              {orderedThemes.map((theme) => {
                const topics = topicsOfTheme(data, theme.id)
                if (topics.length === 0) return null
                return (
                  <div key={theme.id} className="topic-group">
                    <div className="topic-group-name">
                      <span className="mini-bar" style={{ background: theme.color }} aria-hidden="true" />
                      <span className="group-dot" style={{ background: theme.color }} aria-hidden="true" />
                      {theme.name}
                      {/* お気に入りのテーマは見出しの名前のすぐ右に★（12px。v34 追補7の直し） */}
                      {theme.favorite && <PinMark size={12} />}
                    </div>
                    <div className="choices">
                      {topics.map((t) => (
                        <Chip key={t.id} selected={topicIds.includes(t.id)} favorite={t.favorite} onClick={() => toggleTopic(t.id)}>
                          {t.name}
                        </Chip>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="topic-choices-empty">トピックがまだありません</p>
          )}
          {errors.topicIds && <FieldError>{errors.topicIds}</FieldError>}
          <AddTopicLinks
            initialThemeId={() => initialThemeForNewTopic(data, contextThemeId, topicIds)}
            onTopicCreated={addCreatedTopic}
            disabled={busy}
          />
        </fieldset>

        {/* 状態は3つの切り替え（Figma「試作-ソースの追加フォーム」: 地 #F2F2F4・角丸 8 の中に、選んだものだけ白の板） */}
        <div className="field">
          <span className="field-label" id="source-status-label">
            状態
          </span>
          <div className="segmented" role="radiogroup" aria-labelledby="source-status-label">
            {STATUS_CHOICES.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={s === status}
                className={s === status ? 'segment selected' : 'segment'}
                onClick={() => setStatus(s)}
              >
                {STATUS_LABELS[s]}
              </button>
            ))}
          </div>
          {errors.status && <FieldError>{errors.status}</FieldError>}
        </div>

        <label className="field">
          <span className="field-label">
            一言メモ<span className="field-note">（任意）</span>
          </span>
          <textarea value={memo} onChange={(e) => setMemo(e.target.value)} rows={2} placeholder="メモ" />
        </label>

        <FormActions busy={busy} onCancel={onClose} />
      </form>
      {pickFor && data.sources.some((s) => s.id === pickFor) && (
        <InsertTopicsModal
          source={data.sources.find((s) => s.id === pickFor)!}
          onClose={() => setPickFor(null)}
          onDone={onClose}
        />
      )}
    </Modal>
  )
}

/** 「＋ 窓口を追加」（文字だけのボタン。Figma: 13px・Medium・#5E6AD2） */
function AddEntranceButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="add-entrance" onClick={onClick}>
      <Icon name="plus14" size={14} />
      窓口を追加
    </button>
  )
}

/** 窓口の「×」（20px・線 1.5px・#787774） */
function CloseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
      <path d="M6 6l8 8M14 6l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}
