import { Anchor, Text, Title } from '@mantine/core'
import { href } from '../../../app/routing'
import type { Version } from '../../../shared/api/types'
import { Icon } from '../../../shared/ui/icons'

export function HistoryPanel({ versions, project, diagram, version, openMap }: {
  versions: Version[]
  project: string
  diagram?: string
  version: string | null
  openMap: (diagram?: string, version?: string | null) => void
}) {
  return <div className="inspector-body">
    <header className="inspector-head">
      <span className="eyebrow">Публикации</span>
      <Title order={2} className="inspector-title">История</Title>
      <p className="muted small">Каждая публикация фиксирует весь проект: карты, связи и шаги потоков.</p>
    </header>
    {!versions.length && <div className="empty-note">
      <span className="empty-note-icon"><Icon name="history" size={20} /></span>
      <Text size="sm" className="muted">Опубликованных версий пока нет. Опубликуйте проект из верхней панели.</Text>
    </div>}
    <div className="history-list">{versions.map(item => <Anchor key={item.id} className="history-row"
      href={href({ project, diagram, version: item.id })}
      aria-current={version === item.id ? 'page' : undefined}
      onClick={event => { event.preventDefault(); openMap(diagram, item.id) }}>
      <span className="history-icon"><Icon name="history" size={15} /></span>
      <span className="history-copy">
        <span className="history-name">{item.name}</span>
        <span className="muted small">{new Date(item.publishedAt).toLocaleString('ru-RU')} · ревизия {item.revision}</span>
      </span>
      <Icon name="chevron-right" size={14} />
    </Anchor>)}</div>
  </div>
}
