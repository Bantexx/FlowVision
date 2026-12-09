import { useState } from 'react'
import { Button, Select } from '@mantine/core'
import type { Tree } from '../../../shared/api/types'
import type { Write } from '../types'

export function TagAssignments({ tree, kind, id, readonly, busy, write, compact }: {
  tree: Tree
  kind: 'components' | 'relationships'
  id: string
  readonly: boolean
  busy: boolean
  compact?: boolean
  write: Write
}) {
  const groups = tree.tagGroups ?? []
  const [open, setOpen] = useState(false)
  const assignments = (kind === 'components' ? tree.componentTags : tree.relationshipTags)
    ?.filter(tag => tag.objectId === id)
  if (!groups.length) return null

  const tags = groups.map(group => {
    const selected = assignments?.find(tag => tag.groupId === group.id)
    const value = tree.tagValues?.find(value => value.groupId === group.id && value.id === selected?.valueId)
    return { group, value }
  })
  const hasTags = tags.some(tag => tag.value)
  if (readonly && !hasTags) return null

  return <div className="tag-assignments">
    {hasTags && <ul className="assigned-tags" aria-label="Назначенные теги">
      {tags.map(({ group, value }) => value && <li key={group.id} className="chip">
        <span className="slice-swatch" aria-hidden="true" style={{ backgroundColor: value.color }} />
        {compact ? <><span className="tag-group">{group.name}</span><span>{value.name}</span></> : <span>{group.name} · {value.name}</span>}
      </li>)}
    </ul>}
    {!readonly && <Button type="button" size="compact-xs" variant="subtle" aria-expanded={open}
      onClick={() => setOpen(value => !value)}>
      {open ? 'Свернуть теги' : hasTags ? 'Изменить теги' : 'Назначить теги'}
    </Button>}
    {!readonly && open && <div className="tag-fields">
      {tags.map(({ group, value }) => {
        const values = tree.tagValues?.filter(value => value.groupId === group.id) ?? []
        return <Select key={group.id} size="xs" label={group.name} placeholder="Без значения" value={value?.id ?? null}
            clearable disabled={busy || !values.length} data={values.map(item => ({ value: item.id, label: item.name }))}
            onChange={valueId => void write('/' + kind + '/' + id + '/tags/' + group.id, 'PUT', { valueId })} />
      })}
    </div>}
  </div>
}
