import { useMemo, useState } from 'react'
import { Anchor, Button, Menu, TextInput } from '@mantine/core'
import type { Block, Component, Diagram, Tree } from '../../../shared/api/types'
import { c4ViewLabel, componentPath } from '../../../shared/ui/c4Meta'
import { componentVisual, statusMeta } from '../../../shared/ui/componentMeta'
import { Icon } from '../../../shared/ui/icons'
import { DeleteAction } from '../../../shared/access'
import { setLinkedHover, useLinkedHover } from '../hoverLink'

type Props = {
  tree: Tree
  blocks: Block[]
  readonly: boolean
  busy: boolean
  selected: string | null
  currentDiagram?: string
  onSelect: (id: string) => void
  onOpenMap: (id: string) => void
  mapHref: (id: string) => string
  onNewMap: () => void
  onNewComponent: () => void
  onShowExisting?: () => void
  onNewBlock: () => void
  onEditBlock: (block: Block) => void
  onDeleteBlock: (block: Block) => void
  onCollapse: () => void
}

export function ModelSidebar({ tree, blocks, readonly, busy, selected, currentDiagram, onSelect, onOpenMap, mapHref,
  onNewMap, onNewComponent, onShowExisting, onNewBlock, onEditBlock, onDeleteBlock, onCollapse }: Props) {
  const [mode, setMode] = useState<'model' | 'maps'>('model')
  const [query, setQuery] = useState('')
  const [openBranches, setOpenBranches] = useState<Set<string>>(new Set())

  const details = useMemo(() => new Map(tree.diagrams.filter(map => map.scopeId && map.isPrimary !== false && map.viewKind !== 'SystemContext').map(map => [map.scopeId!, map])),
    [tree.diagrams])
  const branches = useMemo(() => {
    const groups = new Map<string | null, Component[]>()
    for (const component of tree.components) {
      const branch = groups.get(component.parentId)
      if (branch) branch.push(component)
      else groups.set(component.parentId, [component])
    }
    return groups
  }, [tree.components])

  const needle = query.trim().toLocaleLowerCase('ru')
  const filtered = needle ? tree.components.filter(component => componentPath(component, tree.components).toLocaleLowerCase('ru').includes(needle)) : []
  const maps = tree.diagrams.filter(diagram => (tree.isC4 || !diagram.scopeId) &&
    (!needle || diagram.name.toLocaleLowerCase('ru').includes(needle)))
  const visibleBranches = needle ? new Map([[null, filtered]]) : branches

  function toggleBranch(id: string) {
    setOpenBranches(previous => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function mapLink(map: Diagram) {
    return <Anchor key={map.id} className="map-link" href={mapHref(map.id)}
      aria-current={currentDiagram === map.id ? 'page' : undefined}
      onClick={event => { event.preventDefault(); onOpenMap(map.id) }}>
      <span className="map-link-icon"><Icon name="map" size={15} /></span>
      <span className="map-link-name" title={map.viewKind ? c4ViewLabel[map.viewKind] : map.name}>{map.name}</span>
    </Anchor>
  }

  return <nav className="panel sidebar" aria-label="Карты и компоненты">
    <header className="sidebar-head">
      <div className="sidebar-project">
        <span className="eyebrow">Проект</span>
        <h2 className="sidebar-title">{tree.name}</h2>
      </div>
      <button type="button" className="icon-button" onClick={onCollapse} aria-label="Свернуть панель компонентов">
        <Icon name="panel-left" size={17} />
      </button>
    </header>

    <div className="sidebar-search">
      <TextInput aria-label="Поиск карт и компонентов" placeholder="Поиск карт и компонентов" leftSection={<Icon name="search" size={15} />}
        value={query} onChange={event => setQuery(event.currentTarget.value)} size="xs" />
    </div>

    {tree.isC4 && <div className="sidebar-mode" role="group" aria-label="Содержимое левой панели">
      <Button size="compact-xs" variant={mode === 'model' ? 'filled' : 'subtle'} aria-pressed={mode === 'model'}
        onClick={() => setMode('model')}>Модель</Button>
      <Button size="compact-xs" variant={mode === 'maps' ? 'filled' : 'subtle'} aria-pressed={mode === 'maps'}
        onClick={() => setMode('maps')}>Карты</Button>
    </div>}
    <div className="sidebar-scroll">
      {(!tree.isC4 || mode === 'maps' || Boolean(needle)) && <section className="sidebar-section">
        <div className="sidebar-section-head">
          <span className="sidebar-label"><Icon name="map" size={13} /> Карты <b>{tree.diagrams.filter(item => tree.isC4 || !item.scopeId).length}</b></span>
          {!readonly && <Button size="compact-xs" variant="subtle" disabled={busy}
            leftSection={<Icon name="plus" size={13} />} onClick={onNewMap}>Новая карта</Button>}
        </div>
        <div className="map-list">
          {maps.map(mapLink)}
          {!maps.length && <p className="sidebar-empty">Карт пока нет.</p>}
        </div>
      </section>}

      {!tree.isC4 && <section className="sidebar-section">
        <div className="sidebar-section-head">
          <span className="sidebar-label"><Icon name="grid" size={13} /> Блоки <b>{blocks.length}</b></span>
          {!readonly && <Button size="compact-xs" variant="subtle" disabled={busy}
            leftSection={<Icon name="plus" size={13} />} onClick={onNewBlock}>Блок</Button>}
        </div>
        {blocks.length
          ? <div className="block-list">{blocks.map(block => {
            const count = tree.components.filter(component => component.blockId === block.id).length
            return <div className="block-row" key={block.id} data-selected={selected === block.id || undefined}>
              <button type="button" className="block-pick" onClick={() => onSelect(block.id)} aria-pressed={selected === block.id}>
                <span className="block-swatch" style={{ color: block.color }}><Icon name="grid" size={13} /></span>
                <span className="block-name" title={block.name}>{block.name}</span>
                <span className="block-count">{count}</span>
              </button>
              {!readonly && <span className="block-actions">
                <button type="button" className="icon-button is-small" aria-label={'Изменить блок: ' + block.name}
                  onClick={() => onEditBlock(block)}><Icon name="pencil" size={12} /></button>
                <DeleteAction><button type="button" className="icon-button is-small" aria-label={'Удалить блок: ' + block.name}
                  onClick={() => onDeleteBlock(block)}><Icon name="trash" size={12} /></button></DeleteAction>
              </span>}
            </div>
          })}</div>
          : <p className="sidebar-empty">Логических блоков пока нет.</p>}
      </section>}

      {(!tree.isC4 || mode === 'model' || Boolean(needle)) && <section className="sidebar-section">
        <div className="sidebar-section-head">
          <span className="sidebar-label"><Icon name="cube" size={13} /> Компоненты <b>{tree.components.length}</b></span>
          {!readonly && (onShowExisting ? <Menu>
            <Menu.Target><Button size="compact-xs" variant="subtle" disabled={busy}
              leftSection={<Icon name="plus" size={13} />}>Добавить</Button></Menu.Target>
            <Menu.Dropdown>
              <Menu.Item onClick={onNewComponent}>Создать объект</Menu.Item>
              <Menu.Item onClick={onShowExisting}>Показать существующий</Menu.Item>
            </Menu.Dropdown>
          </Menu> : <Button size="compact-xs" variant="subtle" disabled={busy || Boolean(tree.isC4)}
            leftSection={<Icon name="plus" size={13} />} onClick={onNewComponent}>Добавить</Button>)}
        </div>
        {visibleBranches.get(null)?.length
          ? <ModelTree branches={visibleBranches} parent={null} open={openBranches} toggle={toggleBranch} selected={selected}
            select={onSelect} details={details} currentDiagram={currentDiagram} mapHref={mapHref} onOpenMap={onOpenMap}
            pathLabel={needle ? component => componentPath(component, tree.components) : undefined} />
          : <p className="sidebar-empty">{needle ? 'Ничего не найдено.' : 'Компонентов пока нет.'}</p>}
      </section>}
    </div>

    <footer className="sidebar-foot">
      <span className="sidebar-stat"><b>{tree.components.length}</b> компонентов</span>
      <span className="sidebar-stat"><b>{tree.diagrams.length}</b> карт</span>
      <span className={'status-pill' + (readonly ? ' is-version' : '')}>
        <i />{readonly ? 'Просмотр' : 'Черновик'}
      </span>
    </footer>
  </nav>
}

function ModelTree({ branches, parent, open, toggle, selected, select, details, currentDiagram, mapHref, onOpenMap, pathLabel }: {
  branches: Map<string | null, Component[]>
  parent: string | null
  open: Set<string>
  toggle: (id: string) => void
  selected: string | null
  select: (id: string) => void
  details: Map<string, Diagram>
  currentDiagram?: string
  mapHref: (id: string) => string
  pathLabel?: (component: Component) => string
  onOpenMap: (id: string) => void
}) {
  const hovered = useLinkedHover()
  const items = branches.get(parent) ?? []
  return <ul className={'model-tree' + (parent ? ' is-nested' : '')}>
    {items.map(component => {
      const children = branches.get(component.id)
      const expanded = open.has(component.id)
      const kind = componentVisual(component)
      const status = statusMeta(component.status)
      const detail = details.get(component.id)
      return <li key={component.id}>
        <div className="tree-row">
          {children
            ? <button type="button" className="tree-toggle" aria-label={'Вложенные компоненты: ' + component.name}
              aria-expanded={expanded} onClick={() => toggle(component.id)}>
              <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={12} />
            </button>
            : <span className="tree-toggle is-blank" aria-hidden="true"><i /></span>}
          <button type="button" className={'tree-label' + (hovered === component.id ? ' is-linked' : '')}
            aria-label={pathLabel?.(component) ?? component.name} aria-pressed={selected === component.id}
            onMouseEnter={() => setLinkedHover(component.id)} onMouseLeave={() => setLinkedHover(null)}
            onFocus={() => setLinkedHover(component.id)} onBlur={() => setLinkedHover(null)}
            onClick={() => select(component.id)}>
            <span className="tree-glyph" style={{ color: kind.color }}><Icon name={kind.icon} size={13} /></span>
            <span title={pathLabel?.(component)}>{pathLabel?.(component) ?? component.name}</span>
            <span className="tree-status" data-status={component.status} title={status.label} />
            {children && <span className="tree-count">{children.length}</span>}
          </button>
          {detail && <Anchor className="icon-button is-small tree-detail" title={'Открыть карту состава: ' + component.name}
            aria-label={'Открыть карту состава: ' + component.name}
            href={mapHref(detail.id)}
            aria-current={currentDiagram === detail.id ? 'page' : undefined}
            onClick={event => { event.preventDefault(); onOpenMap(detail.id) }}>
            <Icon name="layers" size={14} />
          </Anchor>}
        </div>
        {expanded && children && <ModelTree branches={branches} parent={component.id} open={open} toggle={toggle}
          selected={selected} select={select} details={details} currentDiagram={currentDiagram} mapHref={mapHref} onOpenMap={onOpenMap} />}
      </li>
    })}
  </ul>
}
