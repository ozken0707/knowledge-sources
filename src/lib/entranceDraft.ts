// フォームで編集中の窓口（仕様書 v25 13.2・13.5）。純粋関数
//
// 名前と種類は「初期値のままなら行き先に合わせて作り直す、本人が直したらそのまま」。
// そのために、今の行き先から作った初期値（autoName・autoKind）を一緒に持ち、今の値と比べる。
// 「GoogleDriveから選ぶ」で選んだときは、選んだファイル・フォルダの名前が名前の初期値になる。
import { defaultEntranceName, inferKind, kindOfDriveItem } from './destination'
import type { SourceEntrance, SourceKind } from './types'

export interface EntranceDraft {
  /** 画面の並びのための鍵（保存しない） */
  key: string
  /** 既存の窓口の id。新しい窓口は無し（保存のときに付ける） */
  id?: string
  name: string
  /** 今の行き先から作った名前の初期値 */
  autoName: string
  destination: string
  kind: SourceKind | ''
  /** 今の行き先から推定した種類 */
  autoKind: SourceKind | ''
}

export function draftFromEntrance(e: SourceEntrance): EntranceDraft {
  return {
    key: e.id,
    id: e.id,
    name: e.name,
    autoName: defaultEntranceName(e.destination),
    destination: e.destination,
    kind: e.kind,
    autoKind: inferKind(e.destination) ?? '',
  }
}

export function emptyDraft(key: string): EntranceDraft {
  return { key, name: '', autoName: '', destination: '', kind: '', autoKind: '' }
}

/** 行き先を変えた。名前・種類が変更前の初期値のままなら、新しい行き先から作り直す */
export function changeDraftDestination(d: EntranceDraft, destination: string): EntranceDraft {
  const autoName = defaultEntranceName(destination)
  const autoKind = inferKind(destination) ?? ''
  return {
    ...d,
    destination,
    name: d.name === d.autoName ? autoName : d.name,
    autoName,
    kind: d.kind === d.autoKind ? autoKind : d.kind,
    autoKind,
  }
}

/** Google Drive から選んだ。名前の初期値は選んだファイル・フォルダの名前、種類は形式から */
export function pickDraftFromDrive(d: EntranceDraft, item: { name: string; url: string; mimeType: string }): EntranceDraft {
  const autoName = item.name.trim() || defaultEntranceName(item.url)
  const autoKind = kindOfDriveItem(item.mimeType, item.url)
  return {
    ...d,
    destination: item.url,
    name: d.name === d.autoName ? autoName : d.name,
    autoName,
    kind: d.kind === d.autoKind ? autoKind : d.kind,
    autoKind,
  }
}

export type DraftErrors = Partial<Record<'name' | 'destination' | 'kind', string>>

/**
 * 保存の前の検査（v25 13.5）。行き先が空の窓口は捨てる（エラーにしない）。残りが1つも無ければ最初の窓口の行き先のエラー。
 * 窓口が2つ以上（名前の欄を出している）なら、名前は必須。同じソース内での名前の重複は、重なったすべての窓口の名前のエラー。
 * 窓口が1つなら名前の欄は無いので、空なら行き先からの初期値を使う
 */
export function checkDrafts(drafts: EntranceDraft[]): Record<string, DraftErrors> {
  const errors: Record<string, DraftErrors> = {}
  const add = (key: string, field: keyof DraftErrors, message: string) => {
    errors[key] = { ...errors[key], [field]: message }
  }
  const multi = drafts.length >= 2
  const kept = drafts.filter((d) => d.destination.trim() !== '')
  if (kept.length === 0) {
    if (drafts[0]) add(drafts[0].key, 'destination', '行き先を入力してください')
    return errors
  }
  const names = new Map<string, string[]>()
  for (const d of kept) {
    if (!d.kind) add(d.key, 'kind', '種類を選んでください')
    const name = d.name.trim() || (multi ? '' : defaultEntranceName(d.destination))
    if (!name) {
      add(d.key, 'name', '名前を入力してください')
      continue
    }
    names.set(name, [...(names.get(name) ?? []), d.key])
  }
  for (const [name, keys] of names) {
    if (keys.length > 1) for (const key of keys) add(key, 'name', `「${name}」という名前の窓口がほかにもあります`)
  }
  return errors
}
