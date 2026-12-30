import { useState } from 'react'
import { Button, Group, Select, Text } from '@mantine/core'
import type { Tree } from '../../../shared/api/types'
import { iconFor } from '../../../shared/ui/techIcons'
import { Icon } from '../../../shared/ui/icons'
import { DeleteAction } from '../../../shared/access'
import type { Write } from '../types'

export function TechnologyAssignments({ tree, kind, id, readonly, busy, write, compact }: {
  tree: Tree
  kind: 'components' | 'relationships'
  id: string
  readonly: boolean
  busy: boolean
  compact?: boolean
  write: Write
}) {
  const [open, setOpen] = useState(false)
  const technologies = tree.technologies ?? []
  if (!technologies.length) return null
  const path = '/' + kind + '/' + id + '/technologies/'
  const assignments = kind === 'components' ? tree.componentTechnologies : tree.relationshipTechnologies
  const ids = new Set(assignments?.filter(item => item.objectId === id).map(item => item.technologyId))

  const assigned = technologies.filter(item => ids.has(item.id))
  const editor = <div className="tag-fields">
      {assigned.map(item => <Group key={item.id} justify="space-between" gap={4}>
            <Text size="xs">{item.name}</Text>
            {!readonly && <DeleteAction><Button type="button" size="compact-xs" variant="subtle" disabled={busy}
              aria-label={'Снять назначение ' + item.name}
              onClick={() => void write(path + item.id, 'DELETE')}>Снять</Button></DeleteAction>}
      </Group>)}
      {readonly ? !ids.size && <Text size="xs">Технологии не назначены</Text>
        : <Select label="Добавить технологию" size="xs" searchable value={null} disabled={busy}
              data={technologies.filter(item => !ids.has(item.id)).map(item => ({ value: item.id, label: item.name }))}
              nothingFoundMessage="Технологии не найдены"
              onChange={technologyId => { if (technologyId) void write(path + technologyId, 'PUT') }} />}
    </div>

  if (compact) return <section>
    <h3>Технологии</h3>
    <div className="inspector-tech">
      {assigned.map(item => <span key={item.id}>{iconFor(item.name)}</span>)}
      {!readonly && <button type="button" aria-label="Добавить или изменить технологии" aria-expanded={open}
        onClick={() => setOpen(value => !value)}><Icon name="plus" size={13} /></button>}
    </div>
    {!readonly && open && editor}
  </section>

  return <details className="inspector-disclosure tag-assignments" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Технологии</summary>
    {open && editor}
  </details>
}
