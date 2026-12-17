// データ操作の本体（純粋関数）。1操作＝1回の保存（仕様書 4.3）の「1操作」をここで表す。
// 操作はデータとして持つので、競合時は最新ファイルに同じ操作をもう一度当てる（再適用）ことができる。
// 削除の連鎖（4.2）もここに置き、画面側には書かない（4.4）。

import type { DataFile, Source, SourceEntrance, SourceKind, SourceStatus, SourceTopic, Theme, Topic } from '../lib/types'
import { defaultEntranceName } from '../lib/destination'
import { isThemeColor } from '../lib/themeColors'
import { validateDataFile } from './validate'
import { INITIAL_THEME_COLORS, INITIAL_THEME_NAMES, SCHEMA_VERSION, SOURCE_KINDS, SOURCE_STATUSES } from '../lib/types'

/**
 * 窓口の入力（v25 13.5）。id は既存の窓口なら その id。新しい窓口は保存の前に id を付ける（withEntranceIds）。
 * 名前が空なら行き先から初期値を作る（窓口が1つの間はフォームに名前の欄が無いため）
 */
export interface EntranceInput {
  id?: string
  name: string
  destination: string
  kind: SourceKind
}

export interface SourceInput {
  title: string
  memo: string | null
  status: SourceStatus
  topicIds: string[]
  /** フォームでの並び（作った順）。行き先が空の窓口は保存のときに捨てる。残りが1つ以上必要 */
  entrances: EntranceInput[]
}

/** 新しい窓口に id を付ける（操作をデータとして持ち、競合時に同じ id で当て直すため。4.3） */
export function withEntranceIds(input: SourceInput, newId: () => string): SourceInput {
  return { ...input, entrances: input.entrances.map((e) => (e.id ? e : { ...e, id: newId() })) }
}

export type Operation =
  | { type: 'addTheme'; id: string; name: string; color: string }
  | { type: 'renameTheme'; id: string; name: string }
  | { type: 'setThemeColor'; id: string; color: string }
  | { type: 'deleteTheme'; id: string }
  | { type: 'addTopic'; id: string; themeId: string; name: string }
  | { type: 'renameTopic'; id: string; themeId: string; name: string }
  | { type: 'deleteTopic'; id: string }
  /** お気に入りに入れる・外す（v33。Muse の仕様書 v9 17章 追補7）。ほかの変更と同じく更新日時も変える */
  | { type: 'setFavorite'; target: 'theme' | 'topic'; id: string; favorite: boolean }
  | { type: 'addSource'; id: string; input: SourceInput }
  /**
   * ソースの編集。before はフォームを開いた時点の値（急ぎ4点 2）。before があれば、本人が変えた項目だけを最新に当てる
   * （ほかの端末や Muse が直接書いた、ほかの項目の変更は残す）。before が無ければ入力どおりに丸ごと置き換える（古い呼び方）
   */
  | { type: 'updateSource'; id: string; input: SourceInput; before?: SourceInput }
  | { type: 'deleteSource'; id: string }
  | { type: 'setSourceStatus'; id: string; status: SourceStatus }
  /** 削除の取り消し（仕様書 v14 5.6）。削除の直前に控えた要素を、同じ id・同じ中身で戻す */
  | { type: 'restoreDeleted'; snapshot: DeletedSnapshot }
  /** データの読み込み（仕様書 v14 6章 11）。ファイル全体を、検査済みの中身で丸ごと置き換える */
  | { type: 'replaceAll'; data: DataFile }
  /**
   * 所属を足す（v30。Muse の仕様書 v9 15.1・15.3・15.4）。既存のソースをトピックに追加する・未所属のソースをトピックに入れる。
   * すでにある所属はそのまま。undo は「トピックから外す」の取り消し（15.2）: ソースかトピックが消えていたら何もせず GONE で止める
   */
  | { type: 'addLinks'; links: SourceTopic[]; undo?: boolean }
  /** 所属を外す（v30。15.2 トピックから外す・15.3 入れたものの取り消し）。ソースもトピックも消さない。無い所属は何もしない */
  | { type: 'removeLinks'; links: SourceTopic[] }

/** 削除で消える（または所属が外れる）要素の控え。取り消しで戻す */
export interface DeletedSnapshot {
  themes: Theme[]
  topics: Topic[]
  sources: Source[]
  /** ソースと一緒に消える窓口（v25 13.1） */
  sourceEntrances: SourceEntrance[]
  sourceTopics: SourceTopic[]
}

export type DeleteTarget = { kind: 'theme' | 'topic' | 'source'; id: string }

/**
 * 削除の前に、消える要素を控える（純粋関数）。
 * テーマ: テーマ＋配下のトピック＋それらへの所属。トピック: トピック＋所属。ソース: ソース＋所属
 */
export function snapshotForDelete(data: DataFile, target: DeleteTarget): DeletedSnapshot {
  if (target.kind === 'theme') {
    const topics = data.topics.filter((t) => t.themeId === target.id)
    const ids = new Set(topics.map((t) => t.id))
    return {
      themes: data.themes.filter((t) => t.id === target.id),
      topics,
      sources: [],
      sourceEntrances: [],
      sourceTopics: data.sourceTopics.filter((st) => ids.has(st.topicId)),
    }
  }
  if (target.kind === 'topic') {
    return {
      themes: [],
      topics: data.topics.filter((t) => t.id === target.id),
      sources: [],
      sourceEntrances: [],
      sourceTopics: data.sourceTopics.filter((st) => st.topicId === target.id),
    }
  }
  return {
    themes: [],
    topics: [],
    sources: data.sources.filter((s) => s.id === target.id),
    sourceEntrances: data.sourceEntrances.filter((e) => e.sourceId === target.id),
    sourceTopics: data.sourceTopics.filter((st) => st.sourceId === target.id),
  }
}

export function deleteOperation(target: DeleteTarget): Operation {
  if (target.kind === 'theme') return { type: 'deleteTheme', id: target.id }
  if (target.kind === 'topic') return { type: 'deleteTopic', id: target.id }
  return { type: 'deleteSource', id: target.id }
}

/**
 * 保存してはいけない操作。field はフォームのどの項目かを示す。
 * kind: invalid = 入力の不備・名前の重複、missing = 参照先（テーマ・トピック・ソース）が存在しない。
 * 競合時の再適用で missing になったら「同じ要素の競合」として扱う（仕様書 4.3）
 */
export class OperationError extends Error {
  readonly field: string | null
  readonly kind: 'invalid' | 'missing'
  constructor(message: string, field: string | null = null, kind: 'invalid' | 'missing' = 'invalid') {
    super(message)
    this.name = 'OperationError'
    this.field = field
    this.kind = kind
  }
}

/** 「外す」の取り消しで、ソースかトピックがすでに消えていた（OperationError の field。v30 15.2） */
export const GONE = 'gone'

export function createInitialData(now: string, newId: () => string): DataFile {
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: now,
    themes: INITIAL_THEME_NAMES.map((name, i) => ({
      id: newId(),
      name,
      color: INITIAL_THEME_COLORS[name],
      sortOrder: (i + 1) * 10,
      favorite: false,
      createdAt: now,
      updatedAt: now,
    })),
    topics: [],
    sources: [],
    sourceEntrances: [],
    sourceTopics: [],
  }
}

function nextSortOrder(items: { sortOrder: number }[]): number {
  return items.reduce((max, x) => Math.max(max, x.sortOrder), 0) + 10
}

function requireName(raw: string, label: string): string {
  const name = raw.trim()
  if (!name) throw new OperationError(`${label}を入力してください`, 'name')
  return name
}

function requireColor(color: string): string {
  if (!isThemeColor(color)) throw new OperationError('色を選んでください', 'color')
  return color
}

function checkThemeName(data: DataFile, name: string, selfId: string | null) {
  if (data.themes.some((t) => t.name === name && t.id !== selfId)) {
    throw new OperationError(`「${name}」という名前のテーマはすでにあります`, 'name')
  }
}

function checkTopicName(data: DataFile, themeId: string, name: string, selfId: string | null) {
  if (data.topics.some((t) => t.themeId === themeId && t.name === name && t.id !== selfId)) {
    throw new OperationError(`このテーマには「${name}」という名前のトピックがすでにあります`, 'name')
  }
}

function findTheme(data: DataFile, id: string): Theme {
  const theme = data.themes.find((t) => t.id === id)
  if (!theme) throw new OperationError('対象のテーマが見つかりません（ほかの端末で削除された可能性があります）', null, 'missing')
  return theme
}

function findTopic(data: DataFile, id: string): Topic {
  const topic = data.topics.find((t) => t.id === id)
  if (!topic) throw new OperationError('対象のトピックが見つかりません（ほかの端末で削除された可能性があります）', null, 'missing')
  return topic
}

function findSource(data: DataFile, id: string): Source {
  const source = data.sources.find((s) => s.id === id)
  if (!source) throw new OperationError('対象のソースが見つかりません（ほかの端末で削除された可能性があります）', null, 'missing')
  return source
}

/** 窓口の整形済みの入力（id は必ずある） */
type NormalizedEntrance = Required<EntranceInput>

/**
 * ソース入力の検証と整形（仕様書 5.3・v25 13.5）。前後の空白を取り、必須の不足は項目つきで返す。
 * 窓口: 行き先が空の窓口は捨て、残りが1つ以上必要。名前が空なら行き先から初期値を作る。同じソースの中で名前の重複は禁止
 */
export function normalizeSourceInput(data: DataFile, input: SourceInput): SourceInput & { entrances: NormalizedEntrance[] } {
  const title = input.title.trim()
  const memo = input.memo?.trim() ? input.memo.trim() : null
  if (!title) throw new OperationError('タイトルを入力してください', 'title')
  const entrances: NormalizedEntrance[] = []
  for (const e of input.entrances) {
    const destination = e.destination.trim()
    if (!destination) continue
    if (!e.id) throw new OperationError('窓口の id がありません')
    if (!SOURCE_KINDS.includes(e.kind)) throw new OperationError('種類を選んでください', 'kind')
    const name = e.name.trim() || defaultEntranceName(destination)
    if (entrances.some((x) => x.name === name)) {
      throw new OperationError(`「${name}」という名前の窓口がすでにあります`, 'entranceName')
    }
    if (entrances.some((x) => x.id === e.id)) throw new OperationError('窓口の id が重複しています')
    entrances.push({ id: e.id, name, destination, kind: e.kind })
  }
  if (entrances.length === 0) throw new OperationError('行き先を入力してください', 'destination')
  if (!SOURCE_STATUSES.includes(input.status)) throw new OperationError('状態を選んでください', 'status')
  const topicIds = [...new Set(input.topicIds)]
  if (topicIds.length === 0) throw new OperationError('所属トピックを1つ以上選んでください', 'topicIds')
  for (const topicId of topicIds) {
    if (!data.topics.some((t) => t.id === topicId)) {
      throw new OperationError('選んだトピックが見つかりません（ほかの端末で削除された可能性があります）', 'topicIds', 'missing')
    }
  }
  return { ...input, title, memo, topicIds, entrances }
}

/**
 * ソースの窓口を入力どおりに置き換える（v25 13.5）。既存の窓口は id で対応させ、作った日時を保ち、変わったときだけ更新日時を変える。
 * 並び: 残った既存の窓口は今の並びのまま、新しい窓口は入力の順で後ろに足す（作った順）。入力に無い窓口は消す
 */
function replaceEntrances(data: DataFile, sourceId: string, entrances: NormalizedEntrance[], now: string): SourceEntrance[] {
  const byId = new Map(entrances.map((e) => [e.id, e]))
  const kept: SourceEntrance[] = []
  for (const x of data.sourceEntrances) {
    if (x.sourceId !== sourceId) {
      kept.push(x)
      continue
    }
    const e = byId.get(x.id)
    if (!e) continue // 削除された窓口
    byId.delete(x.id)
    const same = x.name === e.name && x.destination === e.destination && x.kind === e.kind
    kept.push(same ? x : { ...x, name: e.name, destination: e.destination, kind: e.kind, updatedAt: now })
  }
  for (const e of entrances) {
    if (!byId.has(e.id)) continue
    // ほかのソースの窓口と id が重なることは無い（新しい id）。念のため重なったら書き込まない
    if (data.sourceEntrances.some((x) => x.id === e.id)) throw new OperationError('窓口の id が重複しています')
    kept.push({ id: e.id, sourceId, name: e.name, destination: e.destination, kind: e.kind, createdAt: now, updatedAt: now })
  }
  return kept
}

/** 保存されているソースを、フォームの入力と同じ形で取り出す（変えた項目だけを当てるときの「最新」） */
export function currentSourceInput(data: DataFile, sourceId: string): SourceInput {
  const s = findSource(data, sourceId)
  return {
    title: s.title,
    memo: s.memo,
    status: s.status,
    topicIds: data.sourceTopics.filter((st) => st.sourceId === sourceId).map((st) => st.topicId),
    entrances: data.sourceEntrances
      .filter((e) => e.sourceId === sourceId)
      .map((e) => ({ id: e.id, name: e.name, destination: e.destination, kind: e.kind })),
  }
}

/** 比べるための整形（前後の空白・空のメモ）。保存のときの整形（normalizeSourceInput）と同じ考え */
const cleanTitle = (t: string) => t.trim()
const cleanMemo = (m: string | null) => (m?.trim() ? m.trim() : null)
const cleanEntrance = (e: EntranceInput) => ({ name: e.name.trim(), destination: e.destination.trim(), kind: e.kind })
const sameEntrance = (a: EntranceInput, b: EntranceInput) => {
  const x = cleanEntrance(a)
  const y = cleanEntrance(b)
  return x.name === y.name && x.destination === y.destination && x.kind === y.kind
}

/**
 * 本人が変えた項目だけを最新に当てる（急ぎ4点 2）。before はフォームを開いた時点、mine は保存する入力、current は最新。
 * - タイトル・メモ・状態: 本人が変えたものだけ mine、ほかは最新のまま
 * - 所属トピック: 本人が足したものを足し、外したものを外す。ほかの所属は最新のまま
 * - 窓口: id で対応させ、本人が変えた欄（名前・行き先・種類）だけを当てる。本人が消した窓口は消し、足した窓口は後ろに足す。
 *   ほかで足された窓口は残す。本人が変えた窓口がほかで消されていたら、本人の変更として戻す（重なりは先に sourceEditConflicts で確認する）
 */
export function mergeSourceEdit(current: SourceInput, before: SourceInput, mine: SourceInput): SourceInput {
  const title = cleanTitle(mine.title) !== cleanTitle(before.title) ? mine.title : current.title
  const memo = cleanMemo(mine.memo) !== cleanMemo(before.memo) ? mine.memo : current.memo
  const status = mine.status !== before.status ? mine.status : current.status

  const added = mine.topicIds.filter((id) => !before.topicIds.includes(id))
  const removed = new Set(before.topicIds.filter((id) => !mine.topicIds.includes(id)))
  const topicIds = [...new Set([...current.topicIds.filter((id) => !removed.has(id)), ...added])]

  const beforeById = new Map(before.entrances.filter((e) => e.id).map((e) => [e.id!, e]))
  const mineById = new Map(mine.entrances.filter((e) => e.id).map((e) => [e.id!, e]))
  const entrances: EntranceInput[] = []
  const placed = new Set<string>()
  for (const c of current.entrances) {
    const b = c.id ? beforeById.get(c.id) : undefined
    if (!b) {
      entrances.push(c) // ほかで足された窓口
      continue
    }
    const m = mineById.get(c.id!)
    if (!m) continue // 本人が消した
    placed.add(c.id!)
    const bc = cleanEntrance(b)
    const mc = cleanEntrance(m)
    entrances.push({
      id: c.id,
      name: mc.name !== bc.name ? m.name : c.name,
      destination: mc.destination !== bc.destination ? m.destination : c.destination,
      kind: mc.kind !== bc.kind ? m.kind : c.kind,
    })
  }
  for (const m of mine.entrances) {
    if (m.id && placed.has(m.id)) continue
    const b = m.id ? beforeById.get(m.id) : undefined
    // 新しい窓口、または本人が変えたのにほかで消されていた窓口（変えていなければ、消されたままにする）
    if (!b || !sameEntrance(b, m)) entrances.push(m)
  }
  return { title, memo, status, topicIds, entrances }
}

/**
 * 本人が変えた項目を、ほかの端末・Muse も（別の値に）変えていたか（急ぎ4点 2・仕様書 4.3 の「同じ要素」を項目ごとに見る）。
 * true なら黙って当てず、どちらを残すか本人に選ばせる。所属トピックは足す・外すだけなので重ならない
 */
export function sourceEditConflicts(data: DataFile, op: Operation): boolean {
  if (op.type !== 'updateSource' || !op.before) return false
  if (!data.sources.some((s) => s.id === op.id)) return false // 消えていたら applyOperation が参照切れとして扱う
  const current = currentSourceInput(data, op.id)
  const { before, input: mine } = op
  const both = <T,>(b: T, m: T, c: T) => m !== b && c !== b && c !== m
  if (both(cleanTitle(before.title), cleanTitle(mine.title), cleanTitle(current.title))) return true
  if (both(cleanMemo(before.memo), cleanMemo(mine.memo), cleanMemo(current.memo))) return true
  if (both(before.status, mine.status, current.status)) return true
  const currentById = new Map(current.entrances.map((e) => [e.id, e]))
  const mineById = new Map(mine.entrances.filter((e) => e.id).map((e) => [e.id!, e]))
  for (const b of before.entrances) {
    const c = currentById.get(b.id)
    const m = mineById.get(b.id!)
    const theirsChanged = !c || !sameEntrance(b, c)
    const mineChanged = !m || !sameEntrance(b, m)
    if (!theirsChanged || !mineChanged) continue
    if (!c && !m) continue // 両方で消した
    if (c && m) {
      const [bc, cc, mc] = [cleanEntrance(b), cleanEntrance(c), cleanEntrance(m)]
      if (!both(bc.name, mc.name, cc.name) && !both(bc.destination, mc.destination, cc.destination) && !both(bc.kind, mc.kind, cc.kind)) continue
    }
    return true // 同じ欄を別の値に変えた／片方が変え、片方が消した
  }
  return false
}

/**
 * 操作を1つ当てた新しいデータを返す（元のデータは変えない）。
 * 参照先が無い・入力が不正な場合は OperationError を投げ、参照切れを書き込まない（4.3）。
 */
export function applyOperation(data: DataFile, op: Operation, now: string): DataFile {
  const d: DataFile = { ...data, updatedAt: now }
  switch (op.type) {
    case 'addTheme': {
      const name = requireName(op.name, 'テーマ名')
      checkThemeName(data, name, null)
      const color = requireColor(op.color)
      d.themes = [...data.themes, { id: op.id, name, color, sortOrder: nextSortOrder(data.themes), favorite: false, createdAt: now, updatedAt: now }]
      return d
    }
    case 'setThemeColor': {
      findTheme(data, op.id)
      const color = requireColor(op.color)
      d.themes = data.themes.map((t) => (t.id === op.id ? { ...t, color, updatedAt: now } : t))
      return d
    }
    case 'renameTheme': {
      findTheme(data, op.id)
      const name = requireName(op.name, 'テーマ名')
      checkThemeName(data, name, op.id)
      d.themes = data.themes.map((t) => (t.id === op.id ? { ...t, name, updatedAt: now } : t))
      return d
    }
    case 'deleteTheme': {
      findTheme(data, op.id)
      // テーマの topics も消し、その topics への所属を外す。sources 自体は消さない（4.2）
      const topicIds = new Set(data.topics.filter((t) => t.themeId === op.id).map((t) => t.id))
      d.themes = data.themes.filter((t) => t.id !== op.id)
      d.topics = data.topics.filter((t) => !topicIds.has(t.id))
      d.sourceTopics = data.sourceTopics.filter((st) => !topicIds.has(st.topicId))
      return d
    }
    case 'addTopic': {
      findTheme(data, op.themeId)
      const name = requireName(op.name, 'トピック名')
      checkTopicName(data, op.themeId, name, null)
      d.topics = [
        ...data.topics,
        { id: op.id, themeId: op.themeId, name, sortOrder: nextSortOrder(data.topics), favorite: false, createdAt: now, updatedAt: now },
      ]
      return d
    }
    case 'renameTopic': {
      findTopic(data, op.id)
      findTheme(data, op.themeId)
      const name = requireName(op.name, 'トピック名')
      // 名前を変えるとき・所属テーマを変えるときも重複を判定する（5.3）
      checkTopicName(data, op.themeId, name, op.id)
      d.topics = data.topics.map((t) => (t.id === op.id ? { ...t, name, themeId: op.themeId, updatedAt: now } : t))
      return d
    }
    case 'deleteTopic': {
      findTopic(data, op.id)
      d.topics = data.topics.filter((t) => t.id !== op.id)
      d.sourceTopics = data.sourceTopics.filter((st) => st.topicId !== op.id)
      return d
    }
    case 'setFavorite': {
      if (typeof op.favorite !== 'boolean') throw new OperationError('お気に入りの値が不正です')
      if (op.target === 'theme') {
        findTheme(data, op.id)
        d.themes = data.themes.map((t) => (t.id === op.id ? { ...t, favorite: op.favorite, updatedAt: now } : t))
      } else {
        findTopic(data, op.id)
        d.topics = data.topics.map((t) => (t.id === op.id ? { ...t, favorite: op.favorite, updatedAt: now } : t))
      }
      return d
    }
    case 'addSource': {
      if (data.sources.some((s) => s.id === op.id)) throw new OperationError('ソースの id が重複しています')
      const input = normalizeSourceInput(data, op.input)
      const { topicIds, entrances, ...fields } = input
      d.sources = [...data.sources, { id: op.id, ...fields, createdAt: now, updatedAt: now }]
      d.sourceEntrances = replaceEntrances(data, op.id, entrances, now)
      d.sourceTopics = [...data.sourceTopics, ...topicIds.map((topicId) => ({ sourceId: op.id, topicId }))]
      return d
    }
    case 'updateSource': {
      findSource(data, op.id)
      const input = normalizeSourceInput(data, op.before ? mergeSourceEdit(currentSourceInput(data, op.id), op.before, op.input) : op.input)
      const { topicIds, entrances, ...fields } = input
      d.sources = data.sources.map((s) => (s.id === op.id ? { ...s, ...fields, updatedAt: now } : s))
      d.sourceEntrances = replaceEntrances(data, op.id, entrances, now)
      d.sourceTopics = [
        ...data.sourceTopics.filter((st) => st.sourceId !== op.id),
        ...topicIds.map((topicId) => ({ sourceId: op.id, topicId })),
      ]
      return d
    }
    case 'deleteSource': {
      findSource(data, op.id)
      d.sources = data.sources.filter((s) => s.id !== op.id)
      // ソースを削除したら窓口も消す（v25 13.1）
      d.sourceEntrances = data.sourceEntrances.filter((e) => e.sourceId !== op.id)
      d.sourceTopics = data.sourceTopics.filter((st) => st.sourceId !== op.id)
      return d
    }
    case 'setSourceStatus': {
      findSource(data, op.id)
      if (!SOURCE_STATUSES.includes(op.status)) throw new OperationError('状態の値が不正です', 'status')
      d.sources = data.sources.map((s) => (s.id === op.id ? { ...s, status: op.status, updatedAt: now } : s))
      return d
    }
    case 'restoreDeleted': {
      // すでにある要素はそのまま（二重に戻さない）。名前の重複と参照切れは書き込まない
      const snap = op.snapshot
      const themes = [...data.themes]
      for (const t of snap.themes) {
        if (themes.some((x) => x.id === t.id)) continue
        if (themes.some((x) => x.name === t.name)) {
          throw new OperationError(`「${t.name}」という名前のテーマがすでにあるため、元に戻せません`)
        }
        themes.push(t)
      }
      const topics = [...data.topics]
      for (const t of snap.topics) {
        if (topics.some((x) => x.id === t.id)) continue
        if (!themes.some((x) => x.id === t.themeId)) findTheme({ ...data, themes }, t.themeId)
        if (topics.some((x) => x.themeId === t.themeId && x.name === t.name)) {
          throw new OperationError(`このテーマには「${t.name}」という名前のトピックがすでにあるため、元に戻せません`)
        }
        topics.push(t)
      }
      const sources = [...data.sources]
      // 取り消しでは窓口も一緒に戻す（v25 13.1）。ソースを戻すときだけ、そのソースの窓口を戻す（すでにあるソースの窓口は今のまま）
      const sourceEntrances = [...data.sourceEntrances]
      for (const s of snap.sources) {
        if (sources.some((x) => x.id === s.id)) continue
        sources.push(s)
        for (const e of snap.sourceEntrances ?? []) {
          if (e.sourceId === s.id && !sourceEntrances.some((x) => x.id === e.id)) sourceEntrances.push(e)
        }
      }
      const sourceTopics = [...data.sourceTopics]
      for (const st of snap.sourceTopics) {
        // ほかの端末で消えたソース・トピックへの所属は戻さない（参照切れを書き込まない）
        if (!sources.some((x) => x.id === st.sourceId) || !topics.some((x) => x.id === st.topicId)) continue
        if (sourceTopics.some((x) => x.sourceId === st.sourceId && x.topicId === st.topicId)) continue
        sourceTopics.push(st)
      }
      d.themes = themes
      d.topics = topics
      d.sources = sources
      d.sourceEntrances = sourceEntrances
      d.sourceTopics = sourceTopics
      return d
    }
    case 'addLinks': {
      const sourceTopics = [...data.sourceTopics]
      for (const l of op.links) {
        const alive = data.sources.some((s) => s.id === l.sourceId) && data.topics.some((t) => t.id === l.topicId)
        if (!alive) {
          // 取り消しは、消えたものを作り直さず止める（削除の取り消しとは別。15.2）
          if (op.undo) throw new OperationError('すでに削除されています', GONE)
          findSource(data, l.sourceId)
          findTopic(data, l.topicId)
        }
        if (sourceTopics.some((x) => x.sourceId === l.sourceId && x.topicId === l.topicId)) continue
        sourceTopics.push({ sourceId: l.sourceId, topicId: l.topicId })
      }
      d.sourceTopics = sourceTopics
      return d
    }
    case 'removeLinks': {
      const drop = new Set(op.links.map((l) => `${l.sourceId}\n${l.topicId}`))
      d.sourceTopics = data.sourceTopics.filter((st) => !drop.has(`${st.sourceId}\n${st.topicId}`))
      return d
    }
    case 'replaceAll': {
      // 画面で検査済みでも、保存の直前にもう一度検査する（壊れたファイルを書き込まない）
      const result = validateDataFile(op.data)
      if (!result.ok) throw new OperationError(`読み込むファイルに問題があります: ${result.messages.join(' / ')}`)
      return { ...result.data, updatedAt: now }
    }
  }
}

/**
 * 操作が触る要素の中身（競合判定用）。読み込み時点と最新とでこれが違えば「相手が同じ要素を変更した」（仕様書 4.3）。
 * 追加の操作は新しい id なので同じ要素は無い（参照先の有無と名前の重複は applyOperation が見る）
 */
export function touchedElements(data: DataFile, op: Operation): string {
  const theme = (id: string) => data.themes.find((t) => t.id === id) ?? null
  const topic = (id: string) => data.topics.find((t) => t.id === id) ?? null
  // ソースと窓口はまとめて1つの要素として比べる（v25 13.1）
  const source = (id: string) => [data.sources.find((s) => s.id === id) ?? null, data.sourceEntrances.filter((e) => e.sourceId === id)]
  const linksOfSource = (id: string) => data.sourceTopics.filter((st) => st.sourceId === id).map((st) => st.topicId).sort()
  const linksOfTopic = (id: string) => data.sourceTopics.filter((st) => st.topicId === id).map((st) => st.sourceId).sort()
  switch (op.type) {
    case 'addTheme':
    case 'addTopic':
    case 'addSource':
    case 'restoreDeleted':
    case 'replaceAll':
    case 'addLinks':
    case 'removeLinks':
      // 所属の付け外し（v30）は、ほかの所属に触れず1件ずつ足す・外すだけなので、相手の変更と重なっても当て直せる。参照先の有無は applyOperation が見る。
      // 取り消しは戻す要素の有無と名前の重複を applyOperation が見る。置き換えは本人が確認済みなので丸ごと当てる
      return ''
    case 'renameTheme':
    case 'setThemeColor':
      return JSON.stringify(theme(op.id))
    case 'deleteTheme':
      // テーマと一緒に消えるトピック（相手が足したトピックを黙って消さない）
      return JSON.stringify([theme(op.id), data.topics.filter((t) => t.themeId === op.id).sort((a, b) => a.id.localeCompare(b.id))])
    case 'renameTopic':
      return JSON.stringify(topic(op.id))
    case 'setFavorite':
      // ほかの変更と同じ（その要素を相手が変えていたら競合。特別な扱いは足さない。追補7）
      return JSON.stringify(op.target === 'theme' ? theme(op.id) : topic(op.id))
    case 'deleteTopic':
      return JSON.stringify([topic(op.id), linksOfTopic(op.id)])
    case 'updateSource':
    case 'deleteSource':
      return JSON.stringify([source(op.id), linksOfSource(op.id)])
    case 'setSourceStatus':
      return JSON.stringify(source(op.id))
  }
}

/** 削除の操作で、対象がすでに無い（相手が先に削除した）か */
export function isAlreadyDeleted(data: DataFile, op: Operation): boolean {
  switch (op.type) {
    case 'deleteTheme':
      return !data.themes.some((t) => t.id === op.id)
    case 'deleteTopic':
      return !data.topics.some((t) => t.id === op.id)
    case 'deleteSource':
      return !data.sources.some((s) => s.id === op.id)
    default:
      return false
  }
}
