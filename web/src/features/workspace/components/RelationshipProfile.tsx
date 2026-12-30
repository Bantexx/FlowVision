import { useEffect, useState } from 'react'
import { Button, Group, NativeSelect, NumberInput, Text, TextInput } from '@mantine/core'
import { levelFor, useSession } from '../../../shared/access'
import { api } from '../../../shared/api/client'
import type { Diagram, DiagramView, Relationship, RelationshipDirection, RelationshipProtocol, RelationshipShape,
  RelationshipStyle, Tree } from '../../../shared/api/types'
import { Icon } from '../../../shared/ui/icons'
import { protocolLabel, relationshipProtocols } from '../../../shared/ui/protocolMeta'
import { defaultRelationshipStyle } from '../canvas/FlowEdge'
import type { Write } from '../types'
import { TagAssignments } from './TagAssignments'
import { TechnologyAssignments } from './TechnologyAssignments'

const directions = { Forward: 'A → B', Bidirectional: 'A ↔ B', Undirected: 'Без направления' } as const
const shapes = { Curve: 'Кривая', Straight: 'Прямая', Orthogonal: 'Под прямым углом' } as const
const previews = { Curve: 'M 2,13 C 12,13 13,3 24,3', Straight: 'M 2,13 L 24,3', Orthogonal: 'M 2,13 H 13 V 3 H 24' } as const

export function RelationshipProfile({ item, project, tree, view, contextQuery, readonly, mapReadonly = readonly, busy, write, close }: {
  item: Relationship
  project: string
  tree: Tree
  view: DiagramView | null
  contextQuery: string
  readonly: boolean
  mapReadonly?: boolean
  busy: boolean
  write: Write
  close: () => void
}) {
  const shared = levelFor(useSession().user, project)
  const [name, setName] = useState(item.name)
  const [protocol, setProtocol] = useState(item.protocol)
  const [direction, setDirection] = useState(item.direction ?? 'Forward')
  const [confirmReverse, setConfirmReverse] = useState<boolean>()
  const [usage, setUsage] = useState<{ flows: string[]; diagrams: Diagram[] }>()
  const path = '/relationships/' + item.id
  const nameOf = (id: string) => tree.components.find(component => component.id === id)?.name
    ?? tree.blocks.find(block => block.id === id)?.name ?? id
  const local = view?.relationshipStyles?.find(style => style.relationshipId === item.id)
    ?? defaultRelationshipStyle(view?.diagram.viewKind ? 'Curve' : 'Legacy')

  useEffect(() => {
    if (!shared) return
    const controller = new AbortController()
    setUsage(undefined)
    void api<{ flows: string[]; diagrams: Diagram[] }>('/' + project + path + '/usage' + contextQuery, 'GET', undefined, controller.signal)
      .then(setUsage).catch(() => {})
    return () => controller.abort()
  }, [project, path, contextQuery, tree.revision, shared])

  async function save(reverse = false, confirmFlows = false) {
    if (!confirmFlows && (reverse || direction !== (item.direction ?? 'Forward')) && usage?.flows.length) {
      setConfirmReverse(reverse)
      return
    }
    if (await write(path, 'PUT', { name, protocol, direction, reverse, confirmFlows })) setConfirmReverse(undefined)
  }

  const style = (fields: Partial<RelationshipStyle>) =>
    write('/diagrams/' + view?.diagram.id + path + '/style', 'PUT', { ...local, ...fields })

  return <section className="inspector-block" aria-label="Карточка связи">
    <div className="block-head">
      <h3>{item.name}</h3>
      <button type="button" className="icon-button is-small" aria-label="Закрыть карточку связи" onClick={close}>
        <Icon name="close" size={14} />
      </button>
    </div>
    <Text size="xs">{nameOf(item.sourceId)} {item.direction === 'Bidirectional' ? '↔' : item.direction === 'Undirected' ? '—' : '→'} {nameOf(item.targetId)}</Text>
    {usage && <Text size="xs" className="muted">{usage.diagrams.length
      ? 'На картах: ' + usage.diagrams.map(map => map.name).join(', ') : 'Связь скрыта на всех картах'}</Text>}
    {readonly ? <Text size="xs">{protocolLabel(item.protocol)}</Text> : <form className="inspector-form" onSubmit={event => {
      event.preventDefault()
      void save()
    }}>
      <TextInput label="Название связи" required maxLength={120} value={name} onChange={event => setName(event.currentTarget.value)} />
      <NativeSelect label="Протокол" value={protocol} data={relationshipProtocols}
        onChange={event => setProtocol(event.currentTarget.value as RelationshipProtocol)} />
      <NativeSelect label="Направление" value={direction}
        data={Object.entries(directions).map(([value, label]) => ({ value, label }))}
        onChange={event => setDirection(event.currentTarget.value as RelationshipDirection)} />
      <Group gap="xs">
        <Button size="xs" type="submit" disabled={busy || !name.trim()}>Сохранить связь</Button>
        <Button size="xs" variant="default" disabled={busy || direction !== 'Forward' || !name.trim()}
          onClick={() => void save(true)}>Развернуть</Button>
      </Group>
      {confirmReverse !== undefined && <div role="alert">
        <Text size="xs">Изменится направление шагов в потоках.</Text>
        <ul>{usage?.flows.map(flow => <li key={flow}>{flow}</li>)}</ul>
        <Button size="xs" disabled={busy} onClick={() => void save(confirmReverse, true)}>Подтвердить</Button>
        <Button size="xs" variant="subtle" onClick={() => setConfirmReverse(undefined)}>Отмена</Button>
      </div>}
    </form>}
    {view?.relationships.some(link => link.id === item.id) && !mapReadonly && <section className="inspector-block">
      <h3>На этой карте</h3>
      <Group gap="xs">
        {Object.entries(shapes).map(([shape, label]) => <Button key={shape} size="compact-xs"
          variant={local.shape === shape ? 'filled' : 'default'} aria-pressed={local.shape === shape}
          disabled={busy} onClick={() => void style({ shape: shape as RelationshipShape, routeOffset: null, routeOffsetEnd: null })}
          leftSection={<svg width="25" height="16" viewBox="0 0 26 16" aria-hidden="true">
            <path d={previews[shape as keyof typeof previews]} stroke="currentColor" strokeWidth="1.5" fill="none" />
          </svg>}>{label}</Button>)}
      </Group>
      <Group grow gap="xs">
        <NumberInput key={'percent:' + local.labelFraction} label="Подпись вдоль линии, %" min={0} max={100}
          disabled={busy} defaultValue={Number((local.labelFraction * 100).toFixed(1))}
          onBlur={event => {
            const value = Number(event.currentTarget.value.replace(',', '.')) / 100
            if (value >= 0 && value <= 1 && Math.abs(value - local.labelFraction) >= 0.001) void style({ labelFraction: value })
          }} />
        <NumberInput key={'offset:' + local.labelOffset} label="Смещение подписи" disabled={busy}
          defaultValue={local.labelOffset} onBlur={event => {
            const value = Number(event.currentTarget.value.replace(',', '.'))
            if (Number.isFinite(value) && value !== local.labelOffset) void style({ labelOffset: value })
          }} />
      </Group>
      <Button size="xs" variant="subtle" disabled={busy} onClick={() => void style({ labelFraction: 0.5, labelOffset: 0 })}>По центру</Button>
      {(local.shape === 'Curve' || local.shape === 'Orthogonal') && <Group gap="xs">
        <NumberInput key={'route:' + local.routeOffset} label={local.shape === 'Curve' ? 'Изгиб у источника' : 'Смещение маршрута'} disabled={busy}
          defaultValue={local.routeOffset ?? 0} onBlur={event => {
            const value = Number(event.currentTarget.value.replace(',', '.'))
            if (Number.isFinite(value) && value !== (local.routeOffset ?? 0)) void style({ routeOffset: value })
          }} />
        {local.shape === 'Curve' && <NumberInput key={'route-end:' + local.routeOffsetEnd} label="Изгиб у получателя"
          disabled={busy} defaultValue={local.routeOffsetEnd ?? 0} onBlur={event => {
            const value = Number(event.currentTarget.value.replace(',', '.'))
            if (Number.isFinite(value) && value !== (local.routeOffsetEnd ?? 0)) void style({ routeOffsetEnd: value })
          }} />}
        <Button size="xs" variant="subtle" disabled={busy || (local.routeOffset == null && local.routeOffsetEnd == null)}
          onClick={() => void style({ routeOffset: null, routeOffsetEnd: null })}>Автомаршрут</Button>
      </Group>}
    </section>}
    <TagAssignments tree={tree} kind="relationships" id={item.id} readonly={readonly} busy={busy} write={write} />
    <TechnologyAssignments tree={tree} kind="relationships" id={item.id} readonly={readonly} busy={busy} write={write} />
  </section>
}
