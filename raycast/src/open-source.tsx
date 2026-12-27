import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Action, ActionPanel, getPreferenceValues, Icon, List, openExtensionPreferences, useNavigation } from '@raycast/api'
import type { SourceEntrance, SourceKind } from '../../src/lib/types'
import { enterAction } from './enterAction'
import { loadData } from './loadData'
import { buildRows, filterEntrances, formatUpdatedAt, searchRows, type SourceRow } from './rows'
import { runEnterAction } from './runEnterAction'

const KIND_ICONS: Record<SourceKind, Icon> = {
  book: Icon.Book,
  site: Icon.Globe,
  pdf: Icon.Document,
  video: Icon.Video,
  folder: Icon.Folder,
  notion: Icon.Text,
  obsidian: Icon.Text,
  other: Icon.Circle,
}

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; rows: SourceRow[]; updatedAt: string }

export default function Command() {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [query, setQuery] = useState('')
  const latestLoad = useRef(0)

  const load = useCallback(async () => {
    const id = ++latestLoad.current
    const result = await loadData(getPreferenceValues<Preferences>().dataFile)
    if (id !== latestLoad.current) return
    setState(
      result.ok
        ? { status: 'ready', rows: buildRows(result.data), updatedAt: formatUpdatedAt(result.data.updatedAt) }
        : { status: 'error', message: result.message },
    )
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // 読み直す間は、前に読んだ行を残さない
  const reload = () => {
    setState({ status: 'loading' })
    void load()
  }

  const allRows = state.status === 'ready' ? state.rows : null
  const rows = useMemo(() => (allRows ? searchRows(allRows, query) : []), [allRows, query])

  return (
    <List
      isLoading={state.status === 'loading'}
      filtering={false}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="ソースを検索"
    >
      {state.status === 'error' && <Message text={state.message} icon={Icon.Warning} onReload={reload} />}
      {state.status === 'ready' && rows.length === 0 && (
        <Message text={state.rows.length === 0 ? 'ソースがまだありません。' : '見つかりませんでした'} onReload={reload} />
      )}
      {state.status === 'ready' && (
        <List.Section title={`ソース ${rows.length} ・ データの更新 ${state.updatedAt}`}>
          {rows.map((row) => (
            <SourceItem key={itemId(query, row.id)} id={itemId(query, row.id)} row={row} onReload={reload} />
          ))}
        </List.Section>
      )}
    </List>
  )
}

/** 検索の文字が変わるたびに id を変え、選択を一番上の行に戻す（前に選んでいた行に選択が残らないように） */
const itemId = (query: string, id: string) => `${query}\n${id}`

function SourceItem({ id, row, onReload }: { id: string; row: SourceRow; onReload: () => void }) {
  const many = row.entrances.length >= 2
  return (
    <List.Item
      id={id}
      icon={many ? Icon.Layers : KIND_ICONS[row.entrances[0].kind]}
      title={row.title}
      subtitle={row.location}
      accessories={many ? [{ text: `窓口 ${row.entrances.length}` }] : []}
      actions={
        <ActionPanel>
          {many ? (
            <Action.Push title="窓口を選ぶ" icon={Icon.Layers} target={<EntranceList row={row} onReload={onReload} />} />
          ) : (
            <EnterItem destination={row.entrances[0].destination} />
          )}
          <CommonActions onReload={onReload} />
        </ActionPanel>
      }
    />
  )
}

function EntranceList({ row, onReload }: { row: SourceRow; onReload: () => void }) {
  const [query, setQuery] = useState('')
  const { pop } = useNavigation()
  // この画面の窓口は開いた時点のもの。読み直すときは一覧に戻り、古い窓口を残さない
  const reload = () => {
    pop()
    onReload()
  }
  const entrances = filterEntrances(row.entrances, query)
  return (
    <List navigationTitle={row.title} filtering={false} onSearchTextChange={setQuery} searchBarPlaceholder="窓口を検索">
      {entrances.length === 0 && <Message text="見つかりませんでした" onReload={reload} />}
      {entrances.map((entrance: SourceEntrance) => (
        <List.Item
          key={itemId(query, entrance.id)}
          id={itemId(query, entrance.id)}
          icon={KIND_ICONS[entrance.kind]}
          title={entrance.name}
          actions={
            <ActionPanel>
              <EnterItem destination={entrance.destination} />
              <CommonActions onReload={reload} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  )
}

function EnterItem({ destination }: { destination: string }) {
  const action = enterAction(destination)
  const copy = action.kind === 'copy'
  return <Action title={copy ? 'コピー' : '開く'} icon={copy ? Icon.Clipboard : Icon.ArrowNe} onAction={() => runEnterAction(action)} />
}

function CommonActions({ onReload }: { onReload: () => void }) {
  return (
    <>
      <Action title="読み直す" icon={Icon.ArrowClockwise} shortcut={{ modifiers: ['cmd'], key: 'r' }} onAction={onReload} />
      <Action title="データファイルを選び直す" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </>
  )
}

/** 一覧の代わりに出す文。最初の一文を見出し、残りを説明にする */
function Message({ text, icon = Icon.MagnifyingGlass, onReload }: { text: string; icon?: Icon; onReload: () => void }) {
  const end = text.indexOf('。') + 1 || text.length
  return (
    <List.EmptyView
      icon={icon}
      title={text.slice(0, end)}
      description={text.slice(end)}
      actions={
        <ActionPanel>
          <CommonActions onReload={onReload} />
        </ActionPanel>
      }
    />
  )
}
