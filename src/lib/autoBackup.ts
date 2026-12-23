// Mac のフォルダへの自動バックアップ（v45。Muse の仕様書 v20 23章、指示書「単位16」）。画面に依存しない部分。
// - 受け取るのは読み込み済みのデータだけ。Drive の読み書き（repository）はここから呼ばない（23.3）
// - その日（日本時間）に1回。新しい順に30個残し、古い控えを消すのは保存が成功したあとだけ（23.1）
// - 手動の書き出し（knowledge-sources-YYYY-MM-DD.json）やほかのファイルには触れない（名前で分ける。23.2）
import { backupText, tokyoDate } from './exportJson'
import type { DataFile } from './types'

export const KEEP_COUNT = 30

const AUTO_NAME = /^knowledge-sources-auto-\d{4}-\d{2}-\d{2}\.json$/
export const autoBackupFileName = (date: Date) => `knowledge-sources-auto-${tokyoDate(date)}.json`

type PermissionResult = 'granted' | 'denied' | 'prompt'

/** 使う分だけの FileSystemDirectoryHandle（許可の関数と showDirectoryPicker は TypeScript の DOM の型に無い） */
export interface BackupFolder {
  readonly name: string
  queryPermission(options: { mode: 'readwrite' }): Promise<PermissionResult>
  requestPermission(options: { mode: 'readwrite' }): Promise<PermissionResult>
  getFileHandle(name: string, options?: { create?: boolean }): Promise<BackupFile>
  removeEntry(name: string): Promise<void>
  values(): AsyncIterable<{ readonly kind: 'file' | 'directory'; readonly name: string }>
}

interface BackupFile {
  getFile(): Promise<{ text(): Promise<string> }>
  createWritable(): Promise<{ write(text: string): Promise<void>; close(): Promise<void>; abort(): Promise<void> }>
}

/** permission: 許可が切れている／notFound: フォルダが見つからない／other: そのほか */
export interface BackupFailure {
  reason: 'permission' | 'notFound' | 'other'
  message: string
}

/** 端末に残す記録（IndexedDB。フォルダのハンドルは IndexedDB にしか入らない） */
export interface BackupRecord {
  folder: BackupFolder
  /** このフォルダに最後に保存できた日時（ISO）。まだなら null */
  lastSavedAt: string | null
  /** 最後の保存が失敗していれば、その理由。保存できたら null */
  failure: BackupFailure | null
}

export interface BackupStore {
  get(): Promise<BackupRecord | null>
  set(record: BackupRecord): Promise<void>
  /** 記録だけを消す（控えのファイルには触れない） */
  clear(): Promise<void>
}

export interface BackupDeps {
  store: BackupStore
  /** 読み込み済みのデータ。まだ無い・データファイルに異常がある間は null（控えを作らず、古い控えも消さない。23.3） */
  getData: () => DataFile | null
  now: () => Date
  /** 同じ端末の別の窓と重ならないように、1つずつ動かす */
  lock: <T>(task: () => Promise<T>) => Promise<T>
}

export type BackupResult =
  /** cleanupFailed: 保存はできたが、30個を超えた古い控えを消せなかった */
  | { kind: 'saved'; record: BackupRecord; cleanupFailed: boolean }
  | { kind: 'failed'; record: BackupRecord; failure: BackupFailure }
  /** 何もしていない（未設定・今日はもう保存した・使えるデータが無い） */
  | { kind: 'skipped'; why: 'notConfigured' | 'alreadySaved' | 'noData'; record: BackupRecord | null }

const errorName = (e: unknown) => (e instanceof Error || e instanceof DOMException ? e.name : '')

export function toFailure(e: unknown): BackupFailure {
  switch (errorName(e)) {
    case 'NotAllowedError':
    case 'SecurityError':
      return { reason: 'permission', message: 'フォルダへの許可が切れています' }
    case 'NotFoundError':
      return { reason: 'notFound', message: '保存先のフォルダが見つかりません' }
    case 'QuotaExceededError':
      return { reason: 'other', message: 'Macの空き容量が足りません' }
    default:
      return { reason: 'other', message: e instanceof Error && e.message ? e.message : String(e) }
  }
}

/** 消してよい古い控え: この機能が作った名前のファイルだけを新しい順に並べ、30個を超えた分。今日の分は必ず残す */
export function oldBackups(names: string[], today: string, keep = KEEP_COUNT): string[] {
  const others = names.filter((n) => AUTO_NAME.test(n) && n !== today)
  return others.sort().reverse().slice(keep - 1)
}

/** 控えを1つ書く。書けたかを読み直して確かめる。途中で失敗したら、前からあった同じ日の控えは元のまま残る（close で差し替わるため） */
async function writeBackup(folder: BackupFolder, name: string, text: string): Promise<void> {
  const existed = await folder.getFileHandle(name).then(
    () => true,
    (e) => {
      if (errorName(e) === 'NotFoundError') return false
      throw e
    },
  )
  const file = await folder.getFileHandle(name, { create: true })
  try {
    const out = await file.createWritable()
    try {
      await out.write(text)
      await out.close()
    } catch (e) {
      await out.abort().catch(() => undefined)
      throw e
    }
    if ((await (await file.getFile()).text()) !== text) throw new Error('書き込んだ中身を確かめられませんでした')
  } catch (e) {
    // 今作った空・書きかけのファイルを、控えとして残さない
    if (!existed) await folder.removeEntry(name).catch(() => undefined)
    throw e
  }
}

async function removeOld(folder: BackupFolder, today: string): Promise<void> {
  const names: string[] = []
  for await (const entry of folder.values()) if (entry.kind === 'file') names.push(entry.name)
  for (const name of oldBackups(names, today)) await folder.removeEntry(name)
}

/** 記録したフォルダへ保存する。force でなければ、その日にもう保存していれば何もしない。許可は求めない（確かめるだけ） */
export function runBackup(deps: BackupDeps, options: { force?: boolean } = {}): Promise<BackupResult> {
  return deps.lock(async () => {
    const record = await deps.store.get()
    if (!record) return { kind: 'skipped', why: 'notConfigured', record }
    const now = deps.now()
    const savedToday = record.lastSavedAt !== null && tokyoDate(new Date(record.lastSavedAt)) === tokyoDate(now)
    if (!options.force && savedToday && !record.failure) return { kind: 'skipped', why: 'alreadySaved', record }
    const data = deps.getData()
    if (!data) return { kind: 'skipped', why: 'noData', record }

    const { folder } = record
    const name = autoBackupFileName(now)
    try {
      if ((await folder.queryPermission({ mode: 'readwrite' })) !== 'granted') {
        throw new DOMException('permission is not granted', 'NotAllowedError')
      }
      await writeBackup(folder, name, backupText(data))
    } catch (e) {
      const failure = toFailure(e)
      const failed = { ...record, failure }
      await deps.store.set(failed).catch(() => undefined) // 記録できなくても、失敗は画面で知らせる
      return { kind: 'failed', record: failed, failure }
    }

    const saved: BackupRecord = { folder, lastSavedAt: now.toISOString(), failure: null }
    // 記録に失敗しても控えはできている（次に開いたとき、同じ日のファイルをもう一度書くだけ）
    await deps.store.set(saved).catch(() => undefined)
    let cleanupFailed = false
    // 書いている間にデータファイルの異常が分かったときも、古い控えは消さない
    if (deps.getData()) await removeOld(folder, name).catch(() => (cleanupFailed = true))
    return { kind: 'saved', record: saved, cleanupFailed }
  })
}

/**
 * 止める（v46。Muse の仕様書 v21 23.4）: 端末の記録だけを消し、消した記録を返す（「元に戻す」で書き戻すため）。
 * 保存した控えのファイルには触れない。保存と同じ順番待ちの中で行う
 */
export function stopBackup({ store, lock }: Pick<BackupDeps, 'store' | 'lock'>): Promise<BackupRecord | null> {
  return lock(async () => {
    const record = await store.get()
    await store.clear()
    return record
  })
}

/** 止める前の記録をそのまま書き戻す。その間に別のフォルダを選び直していたら、それを残して false を返す */
export function restoreBackup({ store, lock }: Pick<BackupDeps, 'store' | 'lock'>, record: BackupRecord): Promise<boolean> {
  return lock(async () => {
    if (await store.get()) return false
    await store.set(record)
    return true
  })
}

/**
 * 自動バックアップを出す端末か（23.1・23.2）: フォルダを選ぶ API があり、PC であること。
 * Android の Chrome にもこの API があるので、API の有無だけでは分けられない
 */
export function isBackupSupported(env: {
  hasPicker: boolean
  userAgent: string
  maxTouchPoints: number
  uaData?: { mobile: boolean; platform: string }
}): boolean {
  if (!env.hasPicker || env.uaData?.mobile || env.uaData?.platform === 'Android') return false
  if (/Android|iPhone|iPad|Mobile/.test(env.userAgent)) return false
  if (/Macintosh/.test(env.userAgent)) return env.maxTouchPoints <= 1 // iPad は Mac と名乗る
  if (/Windows|CrOS/.test(env.userAgent)) return true
  return /Linux/.test(env.userAgent) && env.maxTouchPoints === 0 // Android の「PC 版サイト」は Linux と名乗る
}
