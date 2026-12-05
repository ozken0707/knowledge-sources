// 画面下の通知（仕様書 v22 5.6・5.8）の決まり。純粋関数
//
// - 通知は1つだけ出す。新しい通知で古い通知を置き換える（積み重ねない）
// - ただし、削除の取り消しの通知が出ている間は、コピーの通知を出さない（取り消しの機会を優先）

export type ToastKind = 'info' | 'copy' | 'undo' | 'error'

/** 表示の長さ（ms）。取り消しの処理中だけは自動では消さない（DataContext 側） */
export const TOAST_MS: Record<ToastKind, number> = {
  info: 2000,
  copy: 1500,
  undo: 5000,
  error: 5000,
}

/** いま出ている通知の種類 current に対して、新しい通知 incoming を出すか */
export function shouldShowToast(current: ToastKind | null, incoming: ToastKind): boolean {
  return !(current === 'undo' && incoming === 'copy')
}
