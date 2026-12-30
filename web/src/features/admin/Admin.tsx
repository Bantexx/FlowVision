import { useEffect, useState, type FormEvent } from 'react'
import { Alert, Button, Group, Loader, Modal, NativeSelect, PasswordInput, Switch, TextInput } from '@mantine/core'
import { api, request } from '../../shared/api/client'
import type { Diagram, Project, Tree } from '../../shared/api/types'
import { useSession, type Account, type Level } from '../../shared/access'
import { Icon } from '../../shared/ui/icons'
import { c4ViewLabel } from '../../shared/ui/c4Meta'

const levels = [
  { value: '', label: 'Нет доступа' }, { value: 'Read', label: 'Чтение' },
  { value: 'Edit', label: 'Редактирование' }, { value: 'Delete', label: 'Удаление' },
]
const blank: Account = { id: '', login: '', name: '', admin: false, enabled: true, grants: [] }
const message = (error: unknown) => error instanceof Error ? error.message : 'Не удалось выполнить запрос.'

export default function Admin() {
  const { user } = useSession()
  const [people, setPeople] = useState(Boolean(user))
  const [users, setUsers] = useState<Account[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [project, setProject] = useState('')
  const [tree, setTree] = useState<Tree>()
  const [reload, setReload] = useState(0)
  const [editing, setEditing] = useState<Account>()
  const [action, setAction] = useState<{ kind: 'new' | 'rename' | 'delete'; map?: Diagram }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [ready, setReady] = useState(false)
  const mine = editing?.id === user?.id
  const matches = (name: string) => name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
  const filtered = users.filter(u => matches(u.name + ' ' + u.login))
  const maps = tree?.diagrams.filter(d => matches(d.name))
  const grants = editing?.grants.filter(g => g.projectId === project) ?? []
  const shared = grants.find(g => !g.diagramId)
  const picker = <NativeSelect label="Проект" data={projects.map(p => ({ value: p.id, label: p.name }))}
    value={project} onChange={event => {
      if (event.currentTarget.value === project) return
      setTree(undefined)
      setProject(event.currentTarget.value)
    }} />

  useEffect(() => {
    Promise.all([api<Project[]>(''), user ? request<Account[]>('/admin/users') : []])
      .then(([items, accounts]) => {
        setUsers(accounts)
        setProjects(items)
        setProject(items[0]?.id ?? '')
        setReady(true)
      }).catch(e => setLoadError(message(e)))
  }, [user])

  useEffect(() => {
    if (!project) return
    const controller = new AbortController()
    setLoadError('')
    api<Tree>('/' + project, 'GET', undefined, controller.signal).then(setTree)
      .catch(e => { if (!controller.signal.aborted) setLoadError(message(e)) })
    return () => controller.abort()
  }, [project, reload])

  function grant(diagramId: string | null, value: string) {
    if (!editing) return
    const next = editing.grants.filter(g => g.projectId !== project || diagramId && g.diagramId !== diagramId)
    if (value) next.push({ projectId: project, diagramId, level: value as Level })
    setEditing({ ...editing, grants: next })
  }

  function close() {
    setEditing(undefined)
    setAction(undefined)
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      if (editing) {
        const saved = await request<Account>('/admin/users' + (editing.id ? '/' + editing.id : ''),
          editing.id ? 'PUT' : 'POST', { ...editing, ...fields })
        setUsers(previous => editing.id ? previous.map(u => u.id === saved.id ? saved : u) : [...previous, saved])
        if (mine) location.reload()
      } else if (tree && action) {
        const path = '/' + project + '/diagrams' + (action.map ? '/' + action.map.id : '')
        if (action.kind === 'delete') {
          await api(path + '?revision=' + tree.revision, 'DELETE')
          setUsers(items => items.map(u => ({ ...u, grants: u.grants.filter(g =>
            g.projectId !== project || g.diagramId !== action.map?.id) })))
        } else await api(path, action.map ? 'PUT' : 'POST', { ...fields, revision: tree.revision })
        setTree(undefined)
        setReload(value => value + 1)
        setSearch('')
      }
      close()
    } catch (cause) {
      setError(message(cause))
      if (action) setReload(value => value + 1)
    } finally { setBusy(false) }
  }

  return <main className="project-index admin-page">
    <div className="projects-heading">
      <h1>Администрирование</h1>
      {ready && people && user && <Button leftSection={<Icon name="plus" />} onClick={() => setEditing(blank)}>Добавить пользователя</Button>}
      {!people && tree && <Button leftSection={<Icon name="plus" />} onClick={() => setAction({ kind: 'new' })}>Новая карта</Button>}
    </div>
    <div className="projects-filters">
      <button aria-pressed={people} onClick={() => { setPeople(true); setSearch('') }}>Пользователи и права</button>
      <button aria-pressed={!people} onClick={() => { setPeople(false); setSearch('') }}>Карты</button>
      {(!people || user) && <TextInput leftSection={<Icon name="search" />} value={search} aria-label="Поиск"
        placeholder={people ? 'Имя или логин' : 'Название карты'} onChange={event => setSearch(event.currentTarget.value)} />}
    </div>
    {loadError && <Alert color="red" role="alert">{loadError}</Alert>}
    {!ready && !loadError && <Loader />}
    {ready && (people ? !user
      ? <Alert title="Открытый доступ">Чтобы управлять пользователями и правами, задайте FLOWVISION_ADMIN_PASSWORD при запуске сервера и войдите под логином admin.</Alert>
      : <section className="admin-list">
        {filtered.map(item => <div key={item.id} className="admin-row">
          <span className="project-card-icon"><Icon name="person" /></span>
          <div><strong>{item.name}</strong><small>{item.login}{item.id === user.id && ' · Вы'}</small></div>
          <span>{item.admin ? 'Администратор' : 'Пользователь'}<small>{!item.enabled ? 'Отключён' : item.admin ? 'Все проекты' : 'Назначений — ' + item.grants.length}</small></span>
          <Button variant="default" size="xs" onClick={() => setEditing(item)}>Изменить</Button>
        </div>)}
        {!filtered.length && <p className="muted">Пользователи не найдены</p>}
      </section>
      : !projects.length ? <a href="/">Создайте первый проект</a> : <>
        {picker}
        {!tree && !loadError && <Loader />}
        <section className="admin-list">
          {maps?.map(map => <div key={map.id} className="admin-row">
            <span className="project-card-icon"><Icon name="map" /></span>
            <div><a href={'/projects/' + project + '/diagrams/' + map.id}>{map.name}</a>
              <small>{map.viewKind ? c4ViewLabel[map.viewKind] : 'Карта проекта'}</small></div>
            <Group gap="xs">
              <Button size="xs" variant="default" onClick={() => setAction({ kind: 'rename', map })}>Переименовать</Button>
              <Button size="xs" color="red" variant="subtle" onClick={() => setAction({ kind: 'delete', map })}>Удалить</Button>
            </Group>
          </div>)}
          {maps?.length === 0 && <p className="muted">{search ? 'Карты не найдены' : 'В проекте пока нет карт'}</p>}
        </section>
      </>)}

    <Modal opened={Boolean(editing || action)} onClose={() => { if (!busy) close() }} size={editing ? 'lg' : 'sm'}
      title={editing ? editing.id ? 'Профиль и права' : 'Новый пользователь'
        : action?.kind === 'delete' ? 'Удалить карту?' : action?.map ? 'Переименовать карту' : 'Новая карта'}>
      <form className="admin-form" onSubmit={submit}>
        {editing && <>
          <div className="account-fields">
            <TextInput label="Имя" name="name" defaultValue={editing.name} required maxLength={120} data-autofocus />
            <TextInput label="Логин" name="login" defaultValue={editing.login} required maxLength={80} autoComplete="off" />
            <PasswordInput name="password" label={editing.id ? 'Новый пароль' : 'Пароль'} autoComplete="new-password"
              placeholder="От 12 символов" minLength={12} maxLength={256} required={!editing.id} />
            <NativeSelect label="Роль" disabled={mine} value={editing.admin ? 'admin' : 'user'}
              data={[{ value: 'user', label: 'Пользователь' }, { value: 'admin', label: 'Администратор' }]}
              onChange={event => setEditing({ ...editing, admin: event.currentTarget.value === 'admin' })} />
          </div>
          <Switch label="Учётная запись активна" disabled={mine} checked={editing.enabled}
            onChange={event => setEditing({ ...editing, enabled: event.currentTarget.checked })} />
          {editing.admin ? <p className="muted">Администратор управляет пользователями и всеми проектами.</p>
            : projects.length > 0 && <>
              <h3>Права доступа</h3>
              <p className="muted">Редактирование включает чтение, удаление включает оба права. Доступ к карте открывает общую модель для чтения. Чтобы менять саму модель, назначьте права на весь проект.</p>
              {picker}
              <div className="grant-list">
                <NativeSelect label="Весь проект" data={levels} value={shared?.level ?? ''} onChange={e => grant(null, e.currentTarget.value)} />
                {!shared && tree?.diagrams.map(map => <NativeSelect key={map.id} label={map.name} data={levels}
                  value={grants.find(g => g.diagramId === map.id)?.level ?? ''} onChange={e => grant(map.id, e.currentTarget.value)} />)}
              </div>
            </>}
        </>}
        {action && (action.kind === 'delete' ? <p>Карта «{action.map?.name}» и её потоки будут удалены. Компоненты останутся в модели.</p>
          : <TextInput name="name" label="Название карты" required maxLength={120} defaultValue={action.map?.name} data-autofocus />)}
        {error && <Alert color="red" role="alert">{error}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" disabled={busy} onClick={close}>Отмена</Button>
          <Button type="submit" loading={busy} color={action?.kind === 'delete' ? 'red' : undefined}>
            {action?.kind === 'delete' ? 'Удалить карту' : 'Сохранить'}
          </Button>
        </Group>
      </form>
    </Modal>
  </main>
}
