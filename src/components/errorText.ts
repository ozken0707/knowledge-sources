/**
 * 保存の失敗をフォームやダイアログに出す文に変える。「保存できませんでした。」と理由（仕様書 v8 5.3・v48）。
 * フォームの帯は最初の「。」までを太字にするので、理由はかっこに入れず、必ず2文目から書く
 */
export function errorText(e: unknown): string {
  const reason = e instanceof Error ? e.message : String(e)
  return `保存できませんでした。${reason}`
}
