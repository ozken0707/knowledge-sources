// 開発用の実装（ブラウザのメモリ上だけ。再読み込みで消える）。
// OAuth の承認済み生成元が GitHub Pages だけのため、ローカル開発で画面を確かめるときに使う。本番では使わない。

import type { DataFile, SourceStatus } from '../lib/types'
import { applyOperation, createInitialData, withEntranceIds, type Operation, type SourceInput } from './operations'
import { ConflictError, type Repository } from './repository'

export function createMemoryRepository(): Repository {
  let data: DataFile = createInitialData(new Date().toISOString(), () => crypto.randomUUID())
  if (new URLSearchParams(location.search).has('sample')) data = withSample(data)
  // 保存は1つずつ直列に処理する（4.3）
  let queue: Promise<unknown> = Promise.resolve()
  // 画面確認用: ?delay=ミリ秒 で保存の待ちを変え、?fail で保存を失敗させる（保存中の薄い表示・失敗の通知を見るため。v22）
  const params = new URLSearchParams(location.search)
  const delay = Number(params.get('delay')) || 150
  const fail = params.has('fail')
  // 画面確認用: ?conflict で、テーマ・トピックの追加をそれぞれ最初の1回だけ「ほかの端末と重なった」にする（v35。競合の確認が重なったモーダルの一番上に出るかを見るため）
  // 画面確認用: ?failreload で、最初の読み込みのあとの読み込み（画面に戻ったとき・再試行）を失敗させる（急ぎ4点 1。読み込みの失敗でフォームが消えないかを見るため）
  // （開発時は最初の読み込みが2回走るため、起動から2秒たってからの読み込みだけを失敗させる）
  const failReload = params.has('failreload')
  // 画面確認用: ?loadwait=ミリ秒 で読み込みを待たせる（読み込み中の骨組みを見るため。v42 単位15）
  const loadWait = Number(params.get('loadwait')) || 0
  const startedAt = Date.now()
  const conflictOnce = params.has('conflict') ? new Set<Operation['type']>(['addTheme', 'addTopic']) : new Set<Operation['type']>()

  const run = (op: Operation): Promise<DataFile> => {
    const next = queue.then(async () => {
      await new Promise((r) => setTimeout(r, delay)) // 通信の待ちを模す
      if (fail) throw new TypeError('Failed to fetch')
      if (conflictOnce.delete(op.type)) {
        const latest = structuredClone(data)
        throw new ConflictError('ほかの端末で、同じ項目が先に変更されていました。どちらの変更を残しますか？', () => run(op), async () => latest)
      }
      data = applyOperation(data, op, new Date().toISOString())
      return structuredClone(data)
    })
    queue = next.catch(() => undefined)
    return next
  }
  const id = () => crypto.randomUUID()

  return {
    loadAll: async () => {
      if (failReload && Date.now() - startedAt > 2000) {
        await new Promise((r) => setTimeout(r, delay))
        throw new TypeError('Failed to fetch')
      }
      if (loadWait) await new Promise((r) => setTimeout(r, loadWait))
      return structuredClone(data)
    },
    addTheme: (name, color) => run({ type: 'addTheme', id: id(), name, color }),
    renameTheme: (themeId, name) => run({ type: 'renameTheme', id: themeId, name }),
    setThemeColor: (themeId, color) => run({ type: 'setThemeColor', id: themeId, color }),
    deleteTheme: (themeId) => run({ type: 'deleteTheme', id: themeId }),
    addTopic: (themeId, name) => run({ type: 'addTopic', id: id(), themeId, name }),
    renameTopic: (topicId, themeId, name) => run({ type: 'renameTopic', id: topicId, themeId, name }),
    deleteTopic: (topicId) => run({ type: 'deleteTopic', id: topicId }),
    setFavorite: (target, id, favorite) => run({ type: 'setFavorite', target, id, favorite }),
    addSource: (input: SourceInput) => run({ type: 'addSource', id: id(), input: withEntranceIds(input, id) }),
    updateSource: (sourceId, input, before) => run({ type: 'updateSource', id: sourceId, input: withEntranceIds(input, id), before }),
    deleteSource: (sourceId) => run({ type: 'deleteSource', id: sourceId }),
    setSourceStatus: (sourceId, status: SourceStatus) => run({ type: 'setSourceStatus', id: sourceId, status }),
    restoreDeleted: (snapshot) => run({ type: 'restoreDeleted', snapshot }),
    replaceAll: (data) => run({ type: 'replaceAll', data }),
    addLinks: (links, options) => run({ type: 'addLinks', links, undo: options?.undo }),
    removeLinks: (links) => run({ type: 'removeLinks', links }),
  }
}

/** 画面確認用の見本データ（開発時に ?sample を付けたときだけ） */
function withSample(initial: DataFile): DataFile {
  const ml = 'sample-theme'
  const math = 'sample-math'
  const d = {
    ...initial,
    themes: initial.themes.map((t) => (t.name === '機械学習・深層学習' ? { ...t, id: ml } : t.name === '数学' ? { ...t, id: math } : t)),
  }
  const t = (i: number) => new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString()
  const ops: Operation[] = [
    { type: 'addTopic', id: 'tp-cnn', themeId: ml, name: '画像認識（CNN）' },
    { type: 'addTopic', id: 'tp-tf', themeId: ml, name: 'Transformer' },
    { type: 'addTopic', id: 'tp-empty', themeId: ml, name: '強化学習' },
    { type: 'addSource', id: 's1', input: { title: 'ゼロから作る Deep Learning', entrances: [{ name: '', kind: 'book', destination: '本棚の上段・左から3冊目' }], memo: '7章が CNN', status: 'using', topicIds: ['tp-cnn'] } },
    { type: 'addSource', id: 's2', input: { title: 'Attention Is All You Need', entrances: [{ name: '', kind: 'pdf', destination: 'https://arxiv.org/abs/1706.03762' }], memo: null, status: 'unused', topicIds: ['tp-tf'] } },
    { type: 'addSource', id: 's3', input: { title: 'とても長いタイトルのソースが折り返されるかを確かめるための見本の行です', entrances: [{ name: '', kind: 'folder', destination: '/Users/me/Documents/勉強/機械学習/とても/長い/フォルダの/パス/が/はみ出さないか' }], memo: 'CNN と Transformer の両方に所属', status: 'done', topicIds: ['tp-cnn', 'tp-tf'] } },
    { type: 'addSource', id: 's4', input: { title: '講義動画', entrances: [{ name: '', kind: 'video', destination: 'https://example.com/lecture' }], memo: null, status: 'unused', topicIds: ['tp-cnn'] } },
    { type: 'addSource', id: 's5', input: { title: 'Obsidian の勉強ノート', entrances: [{ name: '', kind: 'obsidian', destination: 'obsidian://open?vault=study' }], memo: null, status: 'using', topicIds: ['tp-tf'] } },
    { type: 'addTopic', id: 'tp-tmp', themeId: ml, name: '仮' },
    { type: 'addSource', id: 's6', input: { title: 'あとで整理する記事', entrances: [{ name: '', kind: 'site', destination: 'https://example.com/later' }], memo: null, status: 'unused', topicIds: ['tp-tmp'] } },
    { type: 'addTopic', id: 'tp-tmp2', themeId: ml, name: '仮2' },
    { type: 'deleteTopic', id: 'tp-tmp' }, // 未所属のソースの見本
    // 2つのテーマにまたがるソースの見本（検索結果では両方のテーマに1回ずつ出る）
    { type: 'addTopic', id: 'tp-la', themeId: math, name: '線形代数' },
    { type: 'addTopic', id: 'tp-stat', themeId: math, name: '確率・統計' },
    { type: 'addSource', id: 's7', input: { title: '統計のための線形代数メモ', entrances: [{ name: '', kind: 'pdf', destination: 'Google ドライブ／数学／線形代数.pdf' }], memo: '固有値の章だけ', status: 'done', topicIds: ['tp-la', 'tp-stat'] } },
    // 窓口が2つ以上のソースの見本（v25。Figma「複数窓口-テーマ画面-ポップアップ-PC」）
    { type: 'addSource', id: 's9', input: { title: 'CNN の講義まわり', memo: '第3回まで', status: 'using', topicIds: ['tp-cnn'], entrances: [
      { name: 'LMS', kind: 'site', destination: 'https://lms.example.ac.jp/course/123' },
      { name: 'シラバス', kind: 'site', destination: 'https://syllabus.example.ac.jp/cnn' },
      { name: '資料フォルダ', kind: 'folder', destination: 'https://drive.google.com/drive/folders/sample' },
      { name: '講義ノート', kind: 'obsidian', destination: 'obsidian://open?vault=study&file=cnn' },
      { name: '教科書の置き場所', kind: 'book', destination: '本棚の上段' },
    ] } },
    { type: 'addSource', id: 's10', input: { title: 'あとで整理する講義の窓口', memo: null, status: 'unused', topicIds: ['tp-tmp2'], entrances: [
      { name: 'LMS', kind: 'site', destination: 'https://lms.example.ac.jp/course/999' },
      { name: 'PDF', kind: 'pdf', destination: 'https://example.com/slides.pdf' },
    ] } },
    { type: 'addSource', id: 's8', input: { title: 'パターン認識と機械学習', entrances: [{ name: '', kind: 'book', destination: '本棚・右の段' }], memo: null, status: 'using', topicIds: ['tp-cnn', 'tp-stat'] } },
    { type: 'deleteTopic', id: 'tp-tmp2' }, // 未所属の、窓口が2つ以上のソースの見本
    // お気に入りの見本（v33。追補7）: テーマ「数学」、トピック「Transformer」「確率・統計」
    { type: 'setFavorite', target: 'theme', id: math, favorite: true },
    { type: 'setFavorite', target: 'topic', id: 'tp-tf', favorite: true },
    { type: 'setFavorite', target: 'topic', id: 'tp-stat', favorite: true },
  ]
  let n = 0
  const withIds = (op: Operation): Operation =>
    op.type === 'addSource' ? { ...op, input: withEntranceIds(op.input, () => `${op.id}-e${++n}`) } : op
  return ops.map(withIds).reduce((acc, op, i) => applyOperation(acc, op, t(i)), d)
}
