// データ形式（仕様書 4章）。各配列は将来の Supabase テーブルと1対1で対応する（9章）

// v2: テーマに color を追加（仕様書 v8 4.1）。v1 のファイルは読み込み時に変換して保存する
// v3: 複数窓口（仕様書 v25 4.1・13章）。sources から destination・kind を外し、sourceEntrances に移した
export const SCHEMA_VERSION = 3

export const SOURCE_KINDS = ['book', 'site', 'pdf', 'video', 'folder', 'notion', 'obsidian', 'other'] as const
export type SourceKind = (typeof SOURCE_KINDS)[number]

export const SOURCE_STATUSES = ['unused', 'using', 'done'] as const
export type SourceStatus = (typeof SOURCE_STATUSES)[number]

export const KIND_LABELS: Record<SourceKind, string> = {
  book: '本',
  site: 'サイト',
  pdf: 'PDF',
  video: '動画',
  folder: 'フォルダ',
  notion: 'Notion',
  obsidian: 'Obsidian',
  other: 'その他',
}

/** 状態の表示名は英語。データ側の値は変えない（仕様書 v8 4.2・5.2） */
export const STATUS_LABELS: Record<SourceStatus, string> = {
  unused: 'Not Started',
  using: 'In Progress',
  done: 'Finished',
}

/** 状態の色（仕様書 v8 5.4） */
export const STATUS_COLORS: Record<SourceStatus, string> = {
  unused: '#787774',
  using: '#65A30D',
  done: '#5E6AD2',
}

/** 状態の並び（フォーム・プルダウンでの表示順） */
export const STATUS_CHOICES: SourceStatus[] = ['unused', 'using', 'done']

/**
 * テーマ色のパレット8色（Muse の仕様書 v16 5.4。2026-12-17 本人決定の新しい8色。v39）。並びもこの順（Figma「試作-テーマの色を変更」）。
 * value は本体（縦線・色の丸）、soft は淡い背景（トップのまとまり・テーマ画面の見出し帯）、text は文字色（進行中の数など、テーマ色で書く文字）、line は見出し帯の下線とスマホの絞り込み欄の枠（Figma にあるのは青 #CEE3FF・青緑 #C8E9E8 だけなので、他の色は淡い背景に本体を 15% 混ぜた値。v39）。
 * 黄は白地で読みにくいので、文字には必ず text（#7C6702）を使う
 */
export const THEME_COLORS = [
  { value: '#EE7A1F', label: 'オレンジ', soft: '#FEF0E9', text: '#A24E05', line: '#FCDECB' },
  { value: '#E96CAD', label: 'ピンク', soft: '#FFEEF5', text: '#AB3B79', line: '#FCDAEA' },
  { value: '#41BA5D', label: '緑', soft: '#E7F9E8', text: '#03782E', line: '#CEF0D3' },
  { value: '#2279DC', label: '青', soft: '#ECF4FE', text: '#1567C2', line: '#CEE3FF' },
  { value: '#925AC9', label: '紫', soft: '#F6F0FF', text: '#824EB4', line: '#E7DAF7' },
  { value: '#F1CB1C', label: '黄', soft: '#FAF4DD', text: '#7C6702', line: '#F9EEC0' },
  { value: '#068C8C', label: '青緑', soft: '#E7F7F7', text: '#057575', line: '#C8E9E8' },
  { value: '#485669', label: 'スレート', soft: '#F1F4F8', text: '#59677B', line: '#D8DCE3' },
] as const
export type ThemeColor = (typeof THEME_COLORS)[number]['value']
export const THEME_COLOR_VALUES: readonly string[] = THEME_COLORS.map((c) => c.value)

/**
 * 旧パレット（v8〜v38）の8色から新しい8色への読み替え（Muse の仕様書 v16 5.4、2026-12-17 本人決定）。
 * 青→青、紫→紫、青緑→青緑、緑→緑、金→黄、橙→オレンジ、桃→ピンク、赤→ピンク
 */
export const LEGACY_THEME_COLORS: Record<string, string> = {
  '#2B5CE6': '#2279DC',
  '#7B3FD4': '#925AC9',
  '#1E8296': '#068C8C',
  '#4CA257': '#41BA5D',
  '#C9A227': '#F1CB1C',
  '#DE6A1F': '#EE7A1F',
  '#D63384': '#E96CAD',
  '#B03030': '#E96CAD',
}

export interface Theme {
  id: string
  name: string
  /** パレット8色のいずれか（v2 から）。パレット外の色は読み込み時に読み替える（v39。validate.ts） */
  color: string
  /** 互換のため残すが、表示順には使わない（表示はお気に入りが先、その中と残りはそれぞれ辞書順。4.2） */
  sortOrder: number
  /**
   * お気に入り（v33。Muse の仕様書 v9 17章 追補7）。schemaVersion は上げない（3 のまま）。
   * ファイルに無いとき・true／false 以外のときは false として読む（validate.ts で整える。はじかない）
   */
  favorite: boolean
  createdAt: string
  updatedAt: string
}

export interface Topic {
  id: string
  themeId: string
  name: string
  sortOrder: number
  /** お気に入り（v33。追補7）。テーマと同じ扱い */
  favorite: boolean
  createdAt: string
  updatedAt: string
}

export interface Source {
  id: string
  title: string
  memo: string | null
  status: SourceStatus
  createdAt: string
  updatedAt: string
}

/**
 * ソースの窓口（v3。仕様書 v25 13.1）。1つのソースに1つ以上。行き先と種類は窓口ごとに持つ。
 * 並び順の項目は持たない（フォームでは作った順＝配列の順、ポップアップでは名前の辞書順）。
 * 名前は同じソースの中で重複しない
 */
export interface SourceEntrance {
  id: string
  sourceId: string
  name: string
  destination: string
  kind: SourceKind
  createdAt: string
  updatedAt: string
}

export interface SourceTopic {
  sourceId: string
  topicId: string
}

export interface DataFile {
  schemaVersion: number
  updatedAt: string
  themes: Theme[]
  topics: Topic[]
  sources: Source[]
  sourceEntrances: SourceEntrance[]
  sourceTopics: SourceTopic[]
}

export const INITIAL_THEME_NAMES = ['機械学習・深層学習', 'アルゴリズム', 'プログラミング', '数学', '語学', 'セキュリティ・CTF']

/** 初期テーマ6件への色の割り当て（Muse の仕様書 v16 5.4）。v1 からの変換と、旧パレットの色の読み替えでも、名前が一致すればこの色を付ける */
export const INITIAL_THEME_COLORS: Record<string, string> = {
  '機械学習・深層学習': '#2279DC',
  アルゴリズム: '#EE7A1F',
  プログラミング: '#41BA5D',
  数学: '#F1CB1C',
  語学: '#925AC9',
  'セキュリティ・CTF': '#E96CAD',
}
