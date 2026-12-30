import { useEffect, useState } from 'react'
import { Button, Group, Text, Textarea, TextInput } from '@mantine/core'
import { api } from '../../../shared/api/client'
import { DeleteAction } from '../../../shared/access'
import type { Write } from '../types'

type Binding = { id: string; repository: string; branch: string; path: string }
type Note = { id: string; projectRevision: number; text: string; createdAt: string; resolution: string | null }
type Check = { status: 'Found' | 'Missing' | 'AccessDenied' | 'Unavailable' | 'TemporaryFailure'; checkedAt: string; commitSha: string | null }
type Actuality = { binding: Binding | null; lastCheck: Check | null; notes: Note[] }
const statusLabel: Record<Check['status'], string> = {
  Found: 'Путь найден',
  Missing: 'Путь отсутствует',
  AccessDenied: 'Доступ запрещён',
  Unavailable: 'Репозиторий или ветка недоступны',
  TemporaryFailure: 'Временный сбой проверки',
}
const date = (value: string) => new Date(value).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })

export function ActualityInspector({ project, componentId, revision, contextQuery, readonly, proposal, busy, write }: {
  project: string
  componentId: string
  revision: number
  contextQuery: string
  readonly: boolean
  proposal?: string
  busy: boolean
  write: Write
}) {
  const [open, setOpen] = useState(false)
  const [reload, setReload] = useState(0)
  const path = '/components/' + componentId + '/actuality'
  return <details className="inspector-disclosure tag-assignments" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Актуальность</summary>
    {open && <ActualityContent key={revision + ':' + reload + ':' + contextQuery}
      url={'/' + project + path + contextQuery}
      path={path} readonly={readonly} inProposal={Boolean(proposal)} busy={busy} write={write}
      refresh={() => setReload(value => value + 1)} />}
  </details>
}

function ActualityContent({ url, path, readonly, inProposal, busy, write, refresh }: {
  url: string; path: string; readonly: boolean; inProposal: boolean; busy: boolean; write: Write; refresh: () => void
}) {
  const data = useActuality(url)
  const [text, setText] = useState('')
  const check = data?.lastCheck
  const binding = data?.binding

  return <div className="tag-fields">
    {data === undefined ? <Text size="xs" role="status">Загрузка…</Text> : data === null
      ? <Text size="xs" role="alert">Не удалось загрузить журнал</Text> : <>
        {binding
          ? <a className="implementation-link" href={codeLink(binding)} target="_blank" rel="noreferrer">
              {binding.repository} · {binding.branch} · {binding.path}
            </a>
          : <Text size="xs">Привязка к коду не задана</Text>}
        {binding && <Group gap={4}>
          <Text size="xs">{check ? statusLabel[check.status] + ' · ' + date(check.checkedAt) : 'Проверок пока нет'}</Text>
          <Button type="button" size="compact-xs" variant="subtle" onClick={refresh}>Обновить</Button>
        </Group>}
        {check?.commitSha && <Text size="xs" title={check.commitSha}>Коммит {check.commitSha.slice(0, 12)}</Text>}
        {!readonly && <BindingForm binding={data.binding} busy={busy}
          save={fields => write(path + '/binding', 'PUT', fields)}
          remove={() => void write(path + '/binding', 'DELETE')} />}
        <Text size="sm" fw={600}>Замечания</Text>
        {!data.notes.length && <Text size="xs" className="muted">{inProposal ? 'Журнал доступен в основном проекте' : 'Замечаний пока нет'}</Text>}
        {data.notes.map(note => <NoteCard key={note.id} note={note} busy={busy} readonly={readonly}
          resolve={async resolution => {
            if (await write(path + '/notes/' + note.id, 'PUT', { resolution })) refresh()
          }} />)}
        {!readonly && !inProposal && <form className="tag-fields" onSubmit={async event => {
          event.preventDefault()
          if (await write(path + '/notes', 'POST', { text })) refresh()
        }}>
          <Textarea label="Новое замечание" size="xs" maxLength={2000} required value={text}
            onChange={event => setText(event.currentTarget.value)} />
          <Button type="submit" size="xs" disabled={busy || !text.trim()}>Добавить замечание</Button>
        </form>}
      </>}
    {data === null && <Button type="button" size="compact-xs" variant="subtle" onClick={refresh}>Повторить</Button>}
  </div>
}

export function useActuality(url: string, revision?: number) {
  const [data, setData] = useState<Actuality | null>()
  useEffect(() => {
    const controller = new AbortController()
    void api<Actuality>(url, 'GET', undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result) })
      .catch(() => { if (!controller.signal.aborted) setData(null) })
    return () => controller.abort()
  }, [url, revision])
  return data
}

export const codeLink = (binding: Binding) => 'https://github.com/' + binding.repository.split('/').map(encodeURIComponent).join('/')
  + '/blob/' + encodeURIComponent(binding.branch) + '/' + binding.path.split('/').map(encodeURIComponent).join('/')

function BindingForm({ binding, busy, save, remove }: {
  binding: Binding | null
  busy: boolean
  save: (fields: { repository: string; branch: string; path: string }) => Promise<unknown>
  remove: () => void
}) {
  const [fields, setFields] = useState({ repository: binding?.repository ?? '', branch: binding?.branch ?? '', path: binding?.path ?? '' })
  return <form className="tag-fields" onSubmit={event => { event.preventDefault(); void save(fields) }}>
    <TextInput label="Репозиторий GitHub" placeholder="владелец/репозиторий" size="xs" required maxLength={240}
      value={fields.repository} onChange={event => setFields({ ...fields, repository: event.currentTarget.value })} />
    <TextInput label="Ветка" size="xs" required maxLength={240} value={fields.branch}
      onChange={event => setFields({ ...fields, branch: event.currentTarget.value })} />
    <TextInput label="Путь в репозитории" size="xs" required maxLength={1024} value={fields.path}
      onChange={event => setFields({ ...fields, path: event.currentTarget.value })} />
    <Group gap={4}>
      <Button type="submit" size="xs" disabled={busy || !fields.repository.trim() || !fields.branch.trim() || !fields.path.trim()}>
        Сохранить привязку
      </Button>
      {binding && <DeleteAction><Button type="button" size="xs" variant="subtle" disabled={busy} onClick={remove}>Снять привязку</Button></DeleteAction>}
    </Group>
  </form>
}

function NoteCard({ note, busy, readonly, resolve }: { note: Note; busy: boolean; readonly: boolean; resolve: (text: string) => Promise<void> }) {
  const [text, setText] = useState('')
  return <div className="actuality-note">
    <Text size="xs" className="muted">{date(note.createdAt)} · ревизия {note.projectRevision}</Text>
    <Text size="sm">{note.text}</Text>
    {note.resolution ? <Text size="xs">Решение · {note.resolution}</Text>
      : readonly ? <Text size="xs">Открыто</Text>
      : <details>
        <summary>Зафиксировать решение</summary>
        <form className="tag-fields" onSubmit={event => { event.preventDefault(); void resolve(text) }}>
          <Textarea label="Решение" size="xs" maxLength={2000} required value={text}
            onChange={event => setText(event.currentTarget.value)} />
          <Button type="submit" size="xs" disabled={busy || !text.trim()}>Закрыть замечание</Button>
        </form>
      </details>}
  </div>
}
