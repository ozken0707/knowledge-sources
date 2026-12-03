// 保存先フォルダを Google Picker で本人が選ぶ（仕様書 4.6）。初回設定のときだけ使う

interface PickerDoc { id: string; name: string }
interface PickerData { action: string; docs?: PickerDoc[] }
interface PickerNs {
  Action: { PICKED: string; CANCEL: string }
  ViewId: { FOLDERS: string }
  DocsView: new (viewId?: string) => {
    setIncludeFolders(v: boolean): unknown
    setSelectFolderEnabled(v: boolean): unknown
    setMimeTypes(m: string): unknown
  }
  PickerBuilder: new () => PickerBuilder
}
interface PickerBuilder {
  addView(v: unknown): PickerBuilder
  setOAuthToken(t: string): PickerBuilder
  setDeveloperKey(k: string): PickerBuilder
  setAppId(id: string): PickerBuilder
  setTitle(t: string): PickerBuilder
  setCallback(cb: (d: PickerData) => void): PickerBuilder
  build(): { setVisible(v: boolean): void }
}
declare global {
  interface Window {
    gapi?: { load(name: string, cb: { callback: () => void; onerror: () => void }): void }
  }
}

let pickerPromise: Promise<PickerNs> | null = null
function loadPicker(): Promise<PickerNs> {
  const ns = () => (window as unknown as { google: { picker: PickerNs } }).google.picker
  pickerPromise ??= new Promise((resolve, reject) => {
    const fail = () => {
      pickerPromise = null
      reject(new Error('フォルダ選択の画面を読み込めませんでした。通信を確認してください'))
    }
    const s = document.createElement('script')
    s.src = 'https://apis.google.com/js/api.js'
    s.async = true
    s.onload = () => window.gapi!.load('picker', { callback: () => resolve(ns()), onerror: fail })
    s.onerror = fail
    document.head.appendChild(s)
  })
  return pickerPromise
}

export async function pickFolder(opts: { accessToken: string; apiKey: string; appId: string }): Promise<PickerDoc | null> {
  const picker = await loadPicker()
  const view = new picker.DocsView(picker.ViewId.FOLDERS)
  view.setIncludeFolders(true)
  view.setSelectFolderEnabled(true)
  view.setMimeTypes('application/vnd.google-apps.folder')
  return new Promise((resolve) => {
    new picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(opts.accessToken)
      .setDeveloperKey(opts.apiKey)
      .setAppId(opts.appId)
      .setTitle('データを保存するフォルダを選んでください')
      .setCallback((d) => {
        if (d.action === picker.Action.PICKED) resolve(d.docs?.[0] ?? null)
        else if (d.action === picker.Action.CANCEL) resolve(null)
      })
      .build()
      .setVisible(true)
  })
}
