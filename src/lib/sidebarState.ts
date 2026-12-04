// サイドバーの開閉状態（仕様書 v9 5.5）
/** 開閉の状態は端末ごとに覚える（データファイルには入れない）。初めては開いた状態 */
const STORAGE_KEY = 'knowledge-sources.sidebarOpen'

export function loadSidebarOpen(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'false'
  } catch {
    return true
  }
}

export function storeSidebarOpen(open: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, String(open))
  } catch {
    // 保存できない環境（プライベートモードなど）では、その場の開閉だけ効かせる
  }
}
