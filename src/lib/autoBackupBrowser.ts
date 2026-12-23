// 自動バックアップ（autoBackup.ts）が使うブラウザの機能: フォルダを選ぶ・IndexedDB・窓どうしの順番待ち
import { isBackupSupported, type BackupFolder, type BackupRecord, type BackupStore } from './autoBackup'

type PickerWindow = Window & {
  showDirectoryPicker?: (options: { id: string; mode: 'readwrite'; startIn: 'documents' }) => Promise<BackupFolder>
}

export function backupSupportedHere(): boolean {
  const uaData = (navigator as Navigator & { userAgentData?: { mobile: boolean; platform: string } }).userAgentData
  return isBackupSupported({
    hasPicker: typeof (window as PickerWindow).showDirectoryPicker === 'function',
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    uaData,
  })
}

/** フォルダを選ぶ。選ばずに閉じたら null。ボタンを押したときにだけ呼ぶ */
export async function pickBackupFolder(): Promise<BackupFolder | null> {
  try {
    return await (window as PickerWindow).showDirectoryPicker!({ id: 'knowledge-sources-backup', mode: 'readwrite', startIn: 'documents' })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return null
    throw e
  }
}

const DB_NAME = 'knowledge-sources'
const STORE_NAME = 'autoBackup'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE_NAME)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode)
      const req = run(tx.objectStore(STORE_NAME))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

/**
 * 記録はログイン中のアカウントごとに分ける（同じ Mac で別のアカウントに切り替えても、
 * そのデータで前のアカウントの控えを上書きしないため）
 */
export function createBackupStore(account: string): BackupStore {
  return {
    get: async () => ((await withStore('readonly', (s) => s.get(account))) as BackupRecord | undefined) ?? null,
    set: async (record) => void (await withStore('readwrite', (s) => s.put(record, account))),
    clear: async () => void (await withStore('readwrite', (s) => s.delete(account))),
  }
}

export const backupLock = <T>(task: () => Promise<T>): Promise<T> =>
  navigator.locks.request('knowledge-sources-auto-backup', task) as Promise<T>
