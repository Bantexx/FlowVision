import { useState, type ReactNode } from 'react'
import { Button, Group, NumberInput, Select, Text, Textarea, TextInput, Title } from '@mantine/core'
import type { Block, Component, Diagram, Placement, Point } from '../../../shared/api/types'
import { componentKinds, componentStatuses, componentVisual, kindMeta, statusMeta } from '../../../shared/ui/componentMeta'
import { c4TypeLabel, componentPath } from '../../../shared/ui/c4Meta'
import { Icon } from '../../../shared/ui/icons'
import { DeleteAction } from '../../../shared/access'
import type { Write } from '../types'

type Props = {
  component: Component
  components: Component[]
  blocks: Block[]
  disabled: boolean
  readonly: boolean
  placement?: Placement
  diagram?: string
  hasDetail: boolean
  onSelect: (id: string) => void
  write: Write
  openDetail?: () => void
  openContext?: () => void
  canShow?: boolean
  onDelete?: () => void
  position: (point: Point) => Promise<boolean>
  projectDetails?: ReactNode
  compactSummary?: ReactNode
  showContents?: boolean
}

export function ComponentInspector({ component, components, blocks, disabled, readonly, placement, diagram,
  hasDetail, onSelect, write, openDetail, openContext, canShow = true, onDelete, position, projectDetails, compactSummary, showContents }: Props) {
  const [draft, setDraft] = useState({
    name: component.name,
    description: component.description,
    parentId: component.parentId,
    kind: component.kind,
    status: component.status,
    blockId: component.blockId,
  })
  const [affectedMaps, setAffectedMaps] = useState<Diagram[]>()
  const [moveParent, setMoveParent] = useState<string | null>(null)
  const [coords, setCoords] = useState<{ x?: string | number; y?: string | number }>({})
  const path = '/components/' + component.id
  const x = coords.x ?? placement?.x ?? 48
  const y = coords.y ?? placement?.y ?? 48
  const children = components.filter(item => item.parentId === component.id)
  const names = new Map(components.map(item => [item.id, item.name]))
  const kind = kindMeta(component.kind)
  const status = statusMeta(component.status)
  const block = blocks.find(item => item.id === component.blockId)
  const trail = (() => {
    const chain: string[] = []
    for (let cursor = component.parentId; cursor && chain.length < 6; cursor = components.find(item => item.id === cursor)?.parentId ?? null)
      chain.unshift(names.get(cursor) ?? '')
    return chain
  })()

  const isContainer = component.c4Type === 'Application' || component.c4Type === 'DataStore'
  const parents = components.filter(item => {
    if (item.id === component.id || item.id === component.parentId) return false
    if (isContainer) return item.c4Type === 'System'
    if (component.c4Type !== 'Component' || !item.c4Type || ['Person', 'System'].includes(item.c4Type)) return false
    for (let id = item.parentId; id; id = components.find(candidate => candidate.id === id)?.parentId ?? null)
      if (id === component.id) return false
    return true
  })

  const editForm = <form className="inspector-form" onSubmit={async event => {
    event.preventDefault()
    const diagramId = draft.blockId && draft.blockId !== component.blockId ? diagram : undefined
    await write(path, 'PUT', { ...draft, diagramId })
  }}>
    <TextInput label="Имя компонента" value={draft.name} required maxLength={120}
      onChange={event => setDraft({ ...draft, name: event.currentTarget.value })} />
    <Textarea label="Описание" autosize minRows={2} maxRows={5} value={draft.description}
      onChange={event => setDraft({ ...draft, description: event.currentTarget.value })} />
    <div className="field-grid">
      <Select label={component.c4Type ? 'Роль' : 'Тип'} allowDeselect={false} value={draft.kind}
        leftSection={<Icon name={kindMeta(draft.kind).icon} size={14} />}
        data={componentKinds.map(item => ({ value: item.value, label: item.label }))}
        onChange={value => value && setDraft({ ...draft, kind: value as Component['kind'] })} />
      <Select label="Статус" allowDeselect={false} value={draft.status} leftSection={<Icon name="check" size={14} />}
        data={componentStatuses.map(item => ({ value: item.value, label: item.label }))}
        onChange={value => value && setDraft({ ...draft, status: value as Component['status'] })} />
    </div>
    {!component.c4Type && <><Select label="Логический блок" placeholder="Без блока" clearable leftSection={<Icon name="grid" size={14} />}
      value={draft.blockId} onChange={blockId => setDraft({ ...draft, blockId })}
      data={blocks.map(item => ({ value: item.id, label: item.name }))} />
    <Select label="Родительский компонент" placeholder="Корень проекта" clearable searchable
      leftSection={<Icon name="branch" size={14} />}
      value={draft.parentId} onChange={parentId => setDraft({ ...draft, parentId })}
      data={components.filter(item => item.id !== component.id).map(item => ({ value: item.id, label: item.name }))} /></>}
    <Button disabled={disabled} type="submit" leftSection={<Icon name="check" size={15} />}>Сохранить компонент</Button>
  </form>

  return <div className="inspector-body">
    <div hidden={showContents === true}>
    {compactSummary ?? <header className="inspector-head">
      <Title order={2} className="sr-only">{component.name}</Title>
      <div className="chip-row">
        {component.c4Type && <span className="chip is-plain">{c4TypeLabel[component.c4Type]}</span>}
        <span className="chip" style={{ color: kind.color, borderColor: kind.color }}>
          <Icon name={kind.icon} size={11} />{kind.label}
        </span>
        <span className="status-badge" data-status={component.status}>{status.label}</span>
        {block && <span className="chip is-plain"><span className="block-swatch" style={{ background: block.color }} />{block.name}</span>}
        {children.length > 0 && <span className="chip is-plain"><Icon name="layers" size={11} />{children.length} внутри</span>}
        {trail.length > 0 && <span className="chip is-plain">{trail.join(' / ')}</span>}
      </div>
    </header>}

    {!component.c4Type && projectDetails}

    </div>

    {component.c4Type !== 'Person' && <section className="inspector-block" hidden={showContents === false}>
      <div className="block-head">
        <h3><Icon name="layers" size={14} /> Состав · {children.length}</h3>
      </div>
      {children.length
        ? <div className="child-list">{children.map(child => {
          const nested = components.filter(item => item.parentId === child.id).length
          const childKind = componentVisual(child)
          const childStatus = statusMeta(child.status).label
          return <button key={child.id} type="button" className="child-row" data-status={child.status} onClick={() => onSelect(child.id)}>
            <span className="child-glyph" style={{ color: childKind.color }}><Icon name={childKind.icon} size={13} /></span>
            <span className="child-name" title={child.name}>{child.name}</span>
            {nested > 0 && <span className="child-count" title={nested + ' внутри'}>{nested}</span>}
            <i className="fv-status-dot" title={childStatus} role="img" aria-label={childStatus} />
          </button>
        })}</div>
        : <p className="muted small">Внутренних компонентов нет — добавьте дочерний компонент, чтобы раскрыть состав.</p>}
      {openDetail && <Button variant="default" disabled={disabled} leftSection={<Icon name="arrow-up-right" size={15} />}
        onClick={openDetail}>{hasDetail || component.c4Type ? 'Открыть состав' : 'Создать карту состава'}</Button>}
      {openContext && <Button variant="subtle" disabled={disabled} onClick={openContext}>Контекст системы</Button>}
    </section>}

    <div hidden={showContents === true}>
    {readonly ? !compactSummary && <div className="readonly-block">
      <Text size="sm" className="muted">{component.description || 'Описание не задано.'}</Text>
    </div> : <>
      {compactSummary ? <details className="inspector-disclosure">
        <summary>Редактировать объект</summary>
        {editForm}
      </details> : editForm}

      {parents.length > 0 && <details className="inspector-disclosure">
        <summary>Переместить в…</summary>
        <form className="inspector-form" onSubmit={async event => {
          event.preventDefault()
          if (!moveParent) return
          const moved = await write<{ diagrams: Diagram[] }>(path + '/move', 'POST', { parentId: moveParent })
          if (moved) { setAffectedMaps(moved.diagrams); setMoveParent(null) }
        }}>
          <Select label="Новый родитель" searchable value={moveParent} onChange={setMoveParent}
            data={parents.map(item => ({ value: item.id, label: componentPath(item, components) }))} />
          <Button disabled={disabled || !moveParent} type="submit">Переместить</Button>
          {affectedMaps && <Text size="xs" role="status">Затронутые карты: {affectedMaps.map(map => map.name).join(', ')}</Text>}
        </form>
      </details>}
      {diagram && canShow && <details className="inspector-disclosure" open={!placement || undefined}>
        <summary><Icon name="grid" size={14} /> Положение на карте <Icon name="chevron-down" size={14} /></summary>
        <form className="inspector-form" onSubmit={async event => {
        event.preventDefault()
        if (await position({ x: Number(x), y: Number(y) })) setCoords({})
      }}>
        <Group grow gap="xs">
          <NumberInput label="Координата X" value={x} onChange={value => setCoords({ ...coords, x: value })} />
          <NumberInput label="Координата Y" value={y} onChange={value => setCoords({ ...coords, y: value })} />
        </Group>
        <Button disabled={disabled || x === '' || y === ''} variant="light" type="submit"
          leftSection={<Icon name="grid" size={15} />}>
          {placement ? 'Обновить позицию' : 'Разместить на карте'}
        </Button>
        {placement && <DeleteAction><Button disabled={disabled} variant="subtle" color="red"
          onClick={() => void write('/diagrams/' + diagram + '/placements/' + component.id, 'DELETE')}>Снять с карты</Button></DeleteAction>}
        </form>
      </details>}
    </>}
    {component.c4Type && projectDetails}

    {!readonly && <DeleteAction><section className="inspector-danger">
      <Button disabled={disabled} variant="subtle" color="red" leftSection={<Icon name="trash" size={15} />}
        onClick={() => {
          if (onDelete) onDelete()
          else if (window.confirm('Удалить компонент «' + component.name + '» из проекта?')) void write(path, 'DELETE')
        }}>Удалить из модели</Button>
    </section></DeleteAction>}
    </div>
  </div>
}
