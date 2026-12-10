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

/** テーマ色のパレット8色（仕様書 v8 5.4）。並びもこの順 */
export const THEME_COLORS = [
  { value: '#2B5CE6', label: '青' },
  { value: '#7B3FD4', label: '紫' },
  { value: '#1E8296', label: '青緑' },
  { value: '#4CA257', label: '緑' },
  { value: '#C9A227', label: '金' },
  { value: '#DE6A1F', label: '橙' },
  { value: '#D63384', label: '桃' },
  { value: '#B03030', label: '赤' },
] as const
export type ThemeColor = (typeof THEME_COLORS)[number]['value']
export const THEME_COLOR_VALUES: readonly string[] = THEME_COLORS.map((c) => c.value)

export interface Theme {
  id: string
  name: string
  /** パレット8色のいずれか（v2 から） */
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

/** 初期テーマ6件への色の割り当て（仕様書 v8 5.4）。v1 からの変換でも、名前が一致すればこの色を付ける */
export const INITIAL_THEME_COLORS: Record<string, string> = {
  '機械学習・深層学習': '#7B3FD4',
  アルゴリズム: '#1E8296',
  プログラミング: '#2B5CE6',
  数学: '#4CA257',
  語学: '#D63384',
  'セキュリティ・CTF': '#B03030',
}
