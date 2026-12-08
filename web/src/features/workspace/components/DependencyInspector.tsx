import { useEffect, useId, useState } from 'react'
import { Button, Checkbox, Group, Text } from '@mantine/core'
import { api } from '../../../shared/api/client'
import type { Dependency, DependencyView } from '../../../shared/api/types'
import { Icon } from '../../../shared/ui/icons'
import { protocolLabel } from '../../../shared/ui/protocolMeta'

type Props = {
  project: string
  revision: number
  id: string
  kind: 'component' | 'block'
  contextQuery: string
  onSelect: (id: string) => void
  onOpenMap: (mapId: string, id: string) => void
}

export function DependencyInspector({ project, revision, id, kind, contextQuery, onSelect, onOpenMap }: Props) {
  const [open, setOpen] = useState(false)
  const [includeContents, setIncludeContents] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const panelId = useId()
  const params = new URLSearchParams(contextQuery)
  if (includeContents) params.set('includeContents', 'true')
  const path = '/' + project + '/dependencies/' + kind + '/' + id + (params.size ? '?' + params : '')
  const request = JSON.stringify([path, revision, attempt])
  const [result, setResult] = useState<{ request: string; data?: DependencyView }>()

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    void api<DependencyView>(path, 'GET', undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult({ request, data }) })
      .catch(() => { if (!controller.signal.aborted) setResult({ request }) })
    return () => controller.abort()
  }, [open, path, request])

  const current = result?.request === request ? result : undefined
  function renderList(title: string, entries: Dependency[], incoming: boolean) {
    return <div>
      <div className="block-head"><h3>{title}</h3></div>
      {entries.length === 0 ? <Text size="xs" className="muted">Связей нет</Text>
        : <div className="relation-list">{entries.map(({ relationship: link, sourceName, targetName, diagrams, neighborId }) => {
          const neighbor = neighborId ?? (incoming ? link.sourceId : link.targetId)
          const neighborName = neighbor === link.sourceId ? sourceName : targetName
          return <div key={link.id} className="relation-row">
            <div className="relation-copy">
              <Text size="sm" fw={600}>{link.name}</Text>
              <Text size="xs" className="muted">{sourceName} {link.direction === 'Bidirectional' ? '↔' : link.direction === 'Undirected' ? '—' : '→'} {targetName}</Text>
              <Text size="xs" className="muted">{protocolLabel(link.protocol) || 'Другой протокол'}</Text>
              <Group gap={4}>
                <Button type="button" variant="subtle" size="compact-xs" onClick={() => onSelect(neighbor)}>
                  {neighborName}
                </Button>
                {diagrams.map(map => <Button type="button" variant="default" size="compact-xs" key={map.id}
                  leftSection={<Icon name="map" size={12} />} onClick={() => onOpenMap(map.id, neighbor)}>
                  {map.name}
                </Button>)}
              </Group>
            </div>
          </div>
        })}</div>}
    </div>
  }

  return <section className="inspector-block dependency-inspector">
    <Button type="button" size="compact-sm" variant="light" leftSection={<Icon name="link" size={14} />}
      aria-controls={panelId} aria-expanded={open} onClick={() => setOpen(value => !value)}>
      Зависимости проекта
    </Button>
    <div id={panelId} hidden={!open}>
      {open && <div className="relation-list">
        {kind === 'component' && <Checkbox size="xs" label="Включить состав" checked={includeContents}
          onChange={event => setIncludeContents(event.currentTarget.checked)} />}
        {!current ? <Text size="xs" role="status">Загрузка зависимостей…</Text>
          : current.data ? <>
            {renderList('Кто вызывает', current.data.incoming, true)}
            {renderList('Кого вызывает', current.data.outgoing, false)}
            {Boolean(current.data.undirected?.length) && renderList('Без направления', current.data.undirected!, false)}
          </> : <div role="alert">
            <Text size="xs">Не удалось загрузить зависимости.</Text>
            <Button type="button" variant="subtle" size="compact-xs" onClick={() => setAttempt(value => value + 1)}>Повторить</Button>
          </div>}
      </div>}
    </div>
  </section>
}
