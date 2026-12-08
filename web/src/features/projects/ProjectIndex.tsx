import { useEffect, useState, type FormEvent } from 'react'
import { Alert, Anchor, Button, Loader, TextInput, Title } from '@mantine/core'
import { api } from '../../shared/api/client'
import type { Project } from '../../shared/api/types'
import { BrandMark } from '../../shared/ui/Brand'
import { Icon } from '../../shared/ui/icons'

export function ProjectIndex({ onOpen }: { onOpen: (project: Project) => void }) {
  const [projects, setProjects] = useState<Project[]>([])
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)

  function refresh() {
    setError('')
    setLoading(true)
    void api<Project[]>('').then(setProjects).catch(() => setError('Не удалось загрузить проекты.'))
      .finally(() => setLoading(false))
  }

  useEffect(refresh, [])

  async function create(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const project = await api<Project>('', 'POST', { name, isC4: true })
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
    <section className="index-hero">
      <div className="hero-aperture"><BrandMark size={64} /></div>
      <div className="hero-copy">
        <span className="eyebrow">Карта архитектуры · рабочее пространство</span>
        <h1 className="hero-title">Flow<span>Vision</span></h1>
        <p className="hero-lead">Живая карта вашей системы: сервисы, связи и потоки на одном полотне.
          Раскрывайте состав компонента прямо на карте и переходите на уровень глубже без потери контекста.</p>
      </div>
      <div className="hero-signature" aria-hidden="true">
        <span>flow</span><span>→</span><span>vision</span>
      </div>
    </section>

    <div className="index-grid">
      <section className="glass-card index-create" aria-labelledby="create-heading">
        <div className="section-heading">
          <span className="section-icon"><Icon name="plus" size={17} /></span>
          <div><h2 id="create-heading">Новый проект</h2>
            <p>Пространство для модели и набора карт.</p></div>
        </div>
        <form onSubmit={create} className="create-form">
          <TextInput label="Название проекта" placeholder="Система обработки заказов" required maxLength={120}
            value={name} onChange={event => setName(event.currentTarget.value)} />
          <Button type="submit" loading={busy} leftSection={<Icon name="plus" size={15} />}>Создать проект</Button>
        </form>
        {error && <Alert color="red" role="alert" mt="md">{error}
          <Button variant="subtle" size="compact-xs" ml="xs" onClick={refresh}>Обновить список</Button></Alert>}
      </section>

      <section className="glass-card index-projects" aria-labelledby="projects-heading">
        <div className="section-heading">
          <span className="section-icon"><Icon name="grid" size={17} /></span>
          <div><h2 id="projects-heading">Проекты</h2>
            <p>{loading ? 'Загрузка пространств…' : projects.length ? 'Выберите пространство, чтобы открыть карту.' : 'Список проектов пока пуст.'}</p></div>
        </div>
        {loading ? <Loader size="sm" aria-label="Загрузка проектов" /> : <div className="project-list">
          {projects.map(project => <Anchor key={project.id} className="project-card"
            href={'/projects/' + project.id}
            onClick={event => { event.preventDefault(); onOpen(project) }}>
            <span className="project-card-icon"><Icon name="cube" size={18} /></span>
            <span className="project-card-name">{project.name}</span>
            <span className="project-card-arrow"><Icon name="arrow-up-right" size={16} /></span>
          </Anchor>)}
        </div>}
      </section>
    </div>

    <div className="index-tips">
      <div className="index-tip"><span><Icon name="layers" size={16} /></span>
        <div><b>Раскрывайте состав</b><p>Дочерние компоненты открываются прямо внутри карточки.</p></div></div>
      <div className="index-tip"><span><Icon name="flow" size={16} /></span>
        <div><b>Прослеживайте потоки</b><p>Шаг потока подсвечивает участников и связи на карте.</p></div></div>
      <div className="index-tip"><span><Icon name="history" size={16} /></span>
        <div><b>Фиксируйте версии</b><p>Публикация сохраняет всю модель целиком и остаётся неизменной.</p></div></div>
    </div>

    <footer className="index-foot">
      <span className="foot-mark"><BrandMark size={18} /></span>
      <span>FlowVision · интерактивная архитектура</span>
      <span className="foot-dot" aria-hidden="true" />
      <span>Черновик и опубликованные версии</span>
    </footer>
  </main>
}
