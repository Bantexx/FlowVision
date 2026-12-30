import { useEffect, useState, type FormEvent } from 'react'
import { ActionIcon, Alert, Anchor, Button, Loader, Modal, TextInput } from '@mantine/core'
import { levelFor, useSession } from '../../shared/access'
import { api } from '../../shared/api/client'
import type { Project } from '../../shared/api/types'
import { readFavorites, readRecentMap, saveFavorites } from './projectPreferences'
import { Icon } from '../../shared/ui/icons'

export function ProjectIndex({ onOpen }: { onOpen: (project: Project, diagram?: string) => void }) {
  const { user } = useSession()
  const manage = !user || user.admin
  const [projects, setProjects] = useState<Project[]>([])
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState('')
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [ascending, setAscending] = useState(true)
  const [favorites, setFavorites] = useState(readFavorites)
  const [recent, setRecent] = useState(readRecentMap)
  const recentProject = recent && levelFor(user, recent.projectId, recent.diagramId) && projects.find(project => project.id === recent.projectId)
  const visible = projects.filter(project =>
    (!onlyFavorites || favorites.includes(project.id)) &&
    project.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    .sort((first, second) => (ascending ? 1 : -1) * first.name.localeCompare(second.name, 'ru'))

  function toggleFavorite(id: string) {
    const next = favorites.includes(id) ? favorites.filter(item => item !== id) : [...favorites, id]
    setFavorites(next)
    saveFavorites(next)
  }

  function refresh() {
    setError('')
    setLoading(true)
    void api<Project[]>('').then(setProjects).catch(() => setError('Не удалось загрузить проекты.'))
      .finally(() => setLoading(false))
  }

  useEffect(refresh, [])
  useEffect(() => {
    if (!recentProject || !recent) return
    const controller = new AbortController()
    api<Project[]>('/' + recentProject.id + '/diagrams', 'GET', undefined, controller.signal)
      .then(maps => {
        const current = maps.find(map => map.id === recent.diagramId)
        if (!current) setRecent(null)
        else if (current.name !== recent.name) setRecent({ ...recent, name: current.name })
      }).catch(() => { if (!controller.signal.aborted) setRecent(null) })
    return () => controller.abort()
  }, [recentProject, recent])

  async function create(event: FormEvent) {
    event.preventDefault()
    const projectName = name.trim()
    if (!projectName) return
    setBusy(true)
    setError('')
    try {
      const project = await api<Project>('', 'POST', { name: projectName, isC4: true })
      setProjects(items => [...items, project])
      setName('')
      onOpen(project)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось создать проект.')
    } finally {
      setBusy(false)
    }
  }

  return <main className="project-index">
    <div className="projects-heading">
      <h1>Проекты</h1>
      {manage && <Button leftSection={<Icon name="plus" />} onClick={() => setCreating(true)}>Новый проект</Button>}
    </div>

    <section className="recent-project">
      <img src="/brand/architecture.svg" alt="" aria-hidden="true" />
      {recentProject && recent ? <div>
        <span className="recent-label"><Icon name="history" /> Последняя карта</span>
        <h2>{recent.name}</h2>
        <p>{recentProject.name}</p>
        <Button component="a" variant="default" href={`/projects/${recentProject.id}/diagrams/${recent.diagramId}`}
          rightSection={<Icon name="arrow-up-right" />} onClick={event => {
            event.preventDefault()
            onOpen(recentProject, recent.diagramId)
          }}>Открыть карту</Button>
      </div> : <div>
        <h2>Архитектурные карты</h2>
        <p>Откройте проект, чтобы работать с его картами.</p>
      </div>}
    </section>

    <div className="projects-filters">
      <button type="button" aria-pressed={!onlyFavorites} onClick={() => setOnlyFavorites(false)}>Все проекты <small>{projects.length}</small></button>
      <button type="button" aria-pressed={onlyFavorites} onClick={() => setOnlyFavorites(true)}><Icon name="star" /> Избранное</button>
      <TextInput aria-label="Найти проект" placeholder="Найти проект" leftSection={<Icon name="search" />}
        value={search} onChange={event => setSearch(event.currentTarget.value)} />
    </div>
    {error && !creating && <Alert color="red" role="alert">{error}
      <Button variant="subtle" size="compact-xs" onClick={refresh}>Обновить список</Button>
    </Alert>}
    {loading ? <Loader size="sm" aria-label="Загрузка проектов" /> : <div className="projects-list">
      {visible.length > 0 && <button type="button" className="project-sort"
        onClick={() => setAscending(!ascending)} aria-label={ascending ? 'Название, от Я до А' : 'Название, от А до Я'}>
        Название <span aria-hidden="true">{ascending ? '↑' : '↓'}</span>
      </button>}
      {visible.length ? visible.map(project => <div className="project-row" key={project.id}>
        <Anchor href={'/projects/' + project.id} onClick={event => {
          event.preventDefault()
          onOpen(project)
        }}><span className="project-card-icon"><Icon name="cube" size={17} /></span>
          <span>{project.name}</span><Icon name="arrow-up-right" size={15} /></Anchor>
        <ActionIcon variant="subtle" color={favorites.includes(project.id) ? 'yellow' : 'gray'}
          aria-label={'Избранное: ' + project.name} aria-pressed={favorites.includes(project.id)}
          onClick={() => toggleFavorite(project.id)}><Icon name="star" fill={favorites.includes(project.id) ? 'currentColor' : 'none'} /></ActionIcon>
      </div>) : !error && <p className="projects-empty">{search ? 'Проекты не найдены' : onlyFavorites ? 'В избранном пока нет проектов' : manage ? 'Создайте первый проект' : 'Нет доступных проектов. Обратитесь к администратору.'}</p>}
    </div>}

    <Modal opened={creating} onClose={() => { if (!busy) { setCreating(false); setError('') } }} title="Новый проект" centered>
      <form onSubmit={create} className="create-form">
        <TextInput label="Название проекта" required maxLength={120} data-autofocus
          value={name} onChange={event => setName(event.currentTarget.value)} />
        {error && <Alert color="red" role="alert">{error}</Alert>}
        <Button type="submit" loading={busy} disabled={!name.trim()}>Создать проект</Button>
      </form>
    </Modal>
  </main>
}
