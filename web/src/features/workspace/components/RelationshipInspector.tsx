import { useMemo, useState } from 'react'
import { Button, Group, Select, Text, TextInput } from '@mantine/core'
import type { Block, Tree, DiagramView, Relationship, RelationshipProtocol } from '../../../shared/api/types'
import { presentComponents } from '../../../shared/api/types'
import { Icon } from '../../../shared/ui/icons'
import { DeleteAction } from '../../../shared/access'
import { protocolLabel, relationshipProtocols } from '../../../shared/ui/protocolMeta'
import type { Write } from '../types'
import { TagAssignments } from './TagAssignments'
import { TechnologyAssignments } from './TechnologyAssignments'

export function RelationshipInspector({ view, all, blocks, tree, diagramPath, readonly, mapReadonly = readonly, busy, write }: {
  view: DiagramView
  all: Relationship[]
  blocks: Block[]
  tree: Tree
  diagramPath: string
  readonly: boolean
  mapReadonly?: boolean
  busy: boolean
  write: Write
}) {
  const [source, setSource] = useState<string | null>(null)
  const [target, setTarget] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [protocol, setProtocol] = useState<RelationshipProtocol>('Other')
  const [editing, setEditing] = useState<string | null>(null)
  const [label, setLabel] = useState('')
  const [editProtocol, setEditProtocol] = useState<RelationshipProtocol>('Other')
  const path = diagramPath + '/relationships'
  const projectComponents = tree.components
  const present = useMemo(() => view.actions
    ? projectComponents.filter(component => view.actions?.connect.includes(component.id))
    : presentComponents(projectComponents, view.placements), [projectComponents, view.placements, view.actions])
  const options = [...present.map(component => ({ value: component.id, label: component.name })),
    ...blocks.map(block => ({ value: block.id, label: 'Блок · ' + block.name }))]
  const names = new Map([...projectComponents, ...blocks].map(item => [item.id, item.name]))
  const endpoints = (relationship: Relationship) => names.get(relationship.sourceId) +
    (relationship.direction === 'Bidirectional' ? ' ↔ ' : relationship.direction === 'Undirected' ? ' — ' : ' → ') +
    names.get(relationship.targetId)
  const badge = (relationship: Relationship) => relationship.protocol === 'Other' ? null
    : <span className={'relation-protocol is-' + relationship.protocol.toLowerCase()}>{protocolLabel(relationship.protocol)}</span>

  async function rename(relationship: Relationship) {
    if (await write('/relationships/' + relationship.id, 'PUT', { name: label, protocol: editProtocol })) setEditing(null)
  }

  return <div className="inspector-body">
    <header className="inspector-head">
      <span className="eyebrow">Карта</span>
      <h2 className="inspector-title">Связи</h2>
      <p className="muted small">Выберите связь на холсте, чтобы изменить её свойства или оформление.</p>
    </header>

    {!mapReadonly && <form className="inspector-form" onSubmit={async event => {
      event.preventDefault()
      if (await write(path, 'POST', { name, sourceId: source, targetId: target, protocol })) {
        setName(''); setSource(null); setTarget(null); setProtocol('Other')
      }
    }}>
      <div className="block-head"><h3><Icon name="plus" size={14} /> Новая связь</h3></div>
      <Select required label="Откуда" data={options} value={source} onChange={setSource} leftSection={<Icon name="branch" size={14} />} />
      <Select required label="Куда" data={options} value={target} onChange={setTarget} leftSection={<Icon name="arrow-up-right" size={14} />} />
      <TextInput required label="Название связи" value={name} maxLength={120} onChange={event => setName(event.currentTarget.value)} />
      <Select label="Протокол" data={relationshipProtocols} value={protocol} allowDeselect={false}
        onChange={value => value && setProtocol(value as RelationshipProtocol)} />
      <Button type="submit" disabled={busy || !source || !target || source === target || !name.trim()}
        leftSection={<Icon name="link" size={15} />}>Создать связь</Button>
    </form>}

    <section className="inspector-block">
      <div className="block-head"><h3>На карте · {view.relationships.length}</h3></div>
      {!view.relationships.length && <p className="muted small">На карте пока нет связей.</p>}
      <div className="relation-list">{view.relationships.map(item => <div className="relation-row" key={item.id}>
        <span className="relation-glyph"><Icon name="link" size={13} /></span>
        <div className="relation-copy">
          <Text fw={600} size="sm">{badge(item)}{item.name}</Text>
          <Text size="xs" className="muted">{endpoints(item)}</Text>
          <TagAssignments tree={tree} kind="relationships" id={item.id} readonly={readonly} busy={busy} write={write} />
          <TechnologyAssignments tree={tree} kind="relationships" id={item.id} readonly={readonly} busy={busy} write={write} />
          {editing === item.id && <div className="relation-edit">
            <TextInput autoFocus size="xs" label="Надпись на линии" value={label} maxLength={120}
              onChange={event => setLabel(event.currentTarget.value)} />
            <Select size="xs" label="Протокол" data={relationshipProtocols} value={editProtocol} allowDeselect={false}
              onChange={value => value && setEditProtocol(value as RelationshipProtocol)} />
            <Group gap="xs">
              <Button size="compact-xs" disabled={busy || !label.trim()} variant="light"
                onClick={() => void rename(item)}>Сохранить надпись</Button>
              <Button size="compact-xs" variant="subtle" onClick={() => setEditing(null)}>Отмена</Button>
            </Group>
          </div>}
        </div>
        {!mapReadonly && editing !== item.id && <Group gap={4} className="relation-actions">
          {!readonly && <button type="button" className="icon-button is-small" aria-label={'Изменить надпись: ' + item.name}
            onClick={() => { setEditing(item.id); setLabel(item.name); setEditProtocol(item.protocol) }}>
            <Icon name="pencil" size={12} />
          </button>}
          <DeleteAction><Button disabled={busy} size="compact-xs" variant="subtle"
            onClick={() => void write(path + '/' + item.id, 'DELETE')}>Скрыть с карты</Button></DeleteAction>
        </Group>}
      </div>)}</div>
    </section>

    {(!mapReadonly || Boolean(tree.tagGroups?.length || tree.technologies?.length)) && all.length > 0 && <section className="inspector-block">
      <div className="block-head"><h3>Связи проекта · {all.length}</h3></div>
      <div className="relation-list">{all.map(item => <div className="relation-row" key={item.id}>
        <span className="relation-glyph"><Icon name="link" size={13} /></span>
        <div className="relation-copy">
          <Text fw={600} size="sm">{badge(item)}{item.name}</Text>
          <Text size="xs" className="muted">{endpoints(item)}</Text>
          {!view.relationships.some(visible => visible.id === item.id) && <>
            <TagAssignments tree={tree} kind="relationships" id={item.id} readonly={readonly} busy={busy} write={write} />
            <TechnologyAssignments tree={tree} kind="relationships" id={item.id} readonly={readonly} busy={busy} write={write} />
          </>}
        </div>
        {!mapReadonly && <Group gap={4} className="relation-actions">
          {view.availableRelationships.some(candidate => candidate.id === item.id) && <Button disabled={busy}
            size="compact-xs" variant="light" onClick={() => void write(path + '/' + item.id, 'PUT')}>Показать на карте</Button>}
          {!readonly && <DeleteAction><Button disabled={busy} size="compact-xs" variant="subtle" color="red" onClick={() => {
            if (window.confirm('Удалить связь «' + item.name + '» из проекта?')) void write('/relationships/' + item.id, 'DELETE')
          }}>Удалить связь</Button></DeleteAction>}
        </Group>}
      </div>)}</div>
    </section>}
  </div>
}
