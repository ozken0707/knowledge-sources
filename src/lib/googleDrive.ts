// Drive API の呼び出しだけ（仕様書 3.2）。認証は持たず、トークンは呼び出し側から受け取る。
// ファイル本体の条件付き保存だけ Drive API v2 を使う。v3 は If-Match を無視するため（仕様書 4.3、検証 2026-12-03）

const V2 = 'https://www.googleapis.com/drive/v2'
const V3 = 'https://www.googleapis.com/drive/v3'
const UPLOAD_V2 = 'https://www.googleapis.com/upload/drive/v2'
const UPLOAD_V3 = 'https://www.googleapis.com/upload/drive/v3'

export const MAIN_FILE_NAME = 'knowledge-sources.json'
/** ファイルの印（仕様書 4.5）。2台目以降の端末はファイル名ではなくこれで探す */
export const MAIN_FILE_PROPERTY = { key: 'role', value: 'knowledge-sources-main' }

export class DriveHttpError extends Error {
  readonly status: number
  constructor(status: number, body: string) {
    super(`Drive API エラー（HTTP ${status}）${body ? `: ${body.slice(0, 300)}` : ''}`)
    this.name = 'DriveHttpError'
    this.status = status
  }
}

export class NetworkError extends Error {
  constructor() {
    super('通信に失敗しました。ネットワークを確認して、もう一度お試しください')
    this.name = 'NetworkError'
  }
}

export interface DriveFileInfo {
  id: string
  name: string
  modifiedTime: string
}

export interface DriveApi {
  getAccountEmail(): Promise<string>
  findMainFiles(): Promise<DriveFileInfo[]>
  /** etag と、ゴミ箱に入っているか */
  getEtag(fileId: string): Promise<{ etag: string; trashed: boolean }>
  getContent(fileId: string): Promise<string>
  createMainFile(folderId: string, content: string): Promise<string>
  /** etag が一致したときだけ書き込む。一致しなければ DriveHttpError(412)。新しい etag を返す */
  updateContentIfMatch(fileId: string, content: string, etag: string): Promise<string>
}

export function createDriveApi(getToken: () => string | null): DriveApi {
  async function request(url: string, init: RequestInit = {}): Promise<Response> {
    const token = getToken()
    if (!token) throw new DriveHttpError(401, '')
    const headers = new Headers(init.headers)
    headers.set('Authorization', `Bearer ${token}`)
    let res: Response
    try {
      res = await fetch(url, { ...init, headers, cache: 'no-store' })
    } catch {
      throw new NetworkError()
    }
    if (!res.ok) throw new DriveHttpError(res.status, await res.text().catch(() => ''))
    return res
  }

  return {
    async getAccountEmail() {
      const res = await request(`${V3}/about?fields=user(emailAddress)`)
      return ((await res.json()) as { user: { emailAddress: string } }).user.emailAddress
    },

    async findMainFiles() {
      const q = `appProperties has { key='${MAIN_FILE_PROPERTY.key}' and value='${MAIN_FILE_PROPERTY.value}' } and trashed = false`
      const params = new URLSearchParams({ q, fields: 'files(id,name,modifiedTime)', pageSize: '100', spaces: 'drive' })
      const res = await request(`${V3}/files?${params}`)
      return ((await res.json()) as { files: DriveFileInfo[] }).files
    },

    async getEtag(fileId) {
      const res = await request(`${V2}/files/${encodeURIComponent(fileId)}?fields=etag,labels(trashed)`)
      const body = (await res.json()) as { etag: string; labels?: { trashed?: boolean } }
      return { etag: body.etag, trashed: body.labels?.trashed === true }
    },

    async getContent(fileId) {
      const res = await request(`${V3}/files/${encodeURIComponent(fileId)}?alt=media`)
      return res.text()
    },

    async createMainFile(folderId, content) {
      const boundary = `ks-${crypto.randomUUID()}`
      const metadata = {
        name: MAIN_FILE_NAME,
        mimeType: 'application/json',
        parents: [folderId],
        appProperties: { [MAIN_FILE_PROPERTY.key]: MAIN_FILE_PROPERTY.value },
      }
      const body =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${content}\r\n--${boundary}--`
      const res = await request(`${UPLOAD_V3}/files?uploadType=multipart&fields=id`, {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      })
      return ((await res.json()) as { id: string }).id
    },

    async updateContentIfMatch(fileId, content, etag) {
      const res = await request(`${UPLOAD_V2}/files/${encodeURIComponent(fileId)}?uploadType=media&fields=etag`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json; charset=UTF-8', 'If-Match': etag },
        body: content,
      })
      return ((await res.json()) as { etag: string }).etag
    },
  }
}
