// Google Picker（公式の選択画面）。
// - 保存先フォルダを本人が選ぶ（仕様書 4.6。初回設定のとき）
// - ソースの行き先にする Drive のファイル・フォルダを選ぶ（仕様書 v14 5.3「GoogleDriveから選ぶ」）
// どちらも権限は drive.file のまま。Picker で選んだものだけがアプリに渡る

interface PickerDoc { id: string; name: string; url?: string; mimeType?: string }
interface PickerData { action: string; docs?: PickerDoc[] }
interface PickerNs {
  Action: { PICKED: string; CANCEL: string }
  ViewId: { FOLDERS: string; DOCS: string }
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
      reject(new Error('Google Drive の選択画面を読み込めませんでした。通信を確認してください'))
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

export interface PickedDriveItem {
  name: string
  url: string
  mimeType: string
}

/** 行き先にする Drive のファイル・フォルダを1つ選ぶ。取り消したら null */
export async function pickDriveItem(opts: { accessToken: string; apiKey: string; appId: string }): Promise<PickedDriveItem | null> {
  const picker = await loadPicker()
  const view = new picker.DocsView(picker.ViewId.DOCS)
  view.setIncludeFolders(true)
  view.setSelectFolderEnabled(true)
  return new Promise((resolve) => {
    new picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(opts.accessToken)
      .setDeveloperKey(opts.apiKey)
      .setAppId(opts.appId)
      .setTitle('行き先にするファイル・フォルダを選んでください')
      .setCallback((d) => {
        if (d.action === picker.Action.PICKED) {
          const doc = d.docs?.[0]
          if (!doc) return resolve(null)
          const mimeType = doc.mimeType ?? ''
          // URL が無い場合は id から作る（フォルダとファイルで形が違う）
          const url =
            doc.url ??
            (mimeType === 'application/vnd.google-apps.folder'
              ? `https://drive.google.com/drive/folders/${doc.id}`
              : `https://drive.google.com/file/d/${doc.id}/view`)
          resolve({ name: doc.name, url, mimeType })
        } else if (d.action === picker.Action.CANCEL) resolve(null)
      })
      .build()
      .setVisible(true)
  })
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
