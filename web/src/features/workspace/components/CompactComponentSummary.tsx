import { useState, type ReactNode } from 'react'
import type { Component, DiagramView, Relationship, Tree } from '../../../shared/api/types'
import { c4TypeLabel } from '../../../shared/ui/c4Meta'
import { kindMeta, statusMeta } from '../../../shared/ui/componentMeta'
import { protocolLabel } from '../../../shared/ui/protocolMeta'
import type { Write } from '../types'
import { useActuality, codeLink } from './ActualityInspector'
import { TagAssignments } from './TagAssignments'
import { TechnologyAssignments } from './TechnologyAssignments'

export function c4Level(type: Component['c4Type']) {
  switch (type) {
    case 'Person':
    case 'System': return 'L1'
    case 'Application':
    case 'DataStore': return 'L2'
    case 'Component': return 'L3'
    default: return '—'
  }
}

export function CompactComponentSummary({ component, tree, view, relationships, contextQuery, readonly, busy, write, onSelect, onRelationship }: {
  component: Component; tree: Tree; view: DiagramView | null; relationships: Relationship[]
  contextQuery: string; readonly: boolean; busy: boolean; write: Write
  onSelect: (id: string) => void; onRelationship: (id: string) => void
}) {
  const [showAll, setShowAll] = useState(false)
  const parent = tree.components.find(item => item.id === component.parentId)
  const mapCount = tree.diagrams.filter(map => map.scopeId === component.id || map.id === view?.diagram.id
    && view.placements.some(item => item.componentId === component.id)).length
  const type = component.c4Type ? c4TypeLabel[component.c4Type] : kindMeta(component.kind).label
  const binding = useActuality('/' + tree.id + '/components/' + component.id + '/actuality' + contextQuery, tree.revision)?.binding
  const rows: [string, ReactNode][] = [
    ['Тип', type],
    ['Статус', <span className="map-node-status" data-status={component.status}><i className="fv-status-dot" />{statusMeta(component.status).label}</span>],
    ['Родитель', parent ? <button title={parent.name} type="button" onClick={() => onSelect(parent.id)}>{parent.name}</button> : '—'],
    ['Карты', mapCount],
    ['Уровень C4', c4Level(component.c4Type)],
  ]
  if (binding) rows.push(['Код', <a href={codeLink(binding)} target="_blank" rel="noreferrer" title={binding.repository + '/' + binding.path}>{binding.path}</a>])
  const links = relationships.filter(link => link.sourceId === component.id || link.targetId === component.id)

  return <div className="component-summary">
    <dl className="component-facts">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {component.description && <section>
      <h3>Описание</h3>
      <p>{component.description}</p>
    </section>}
    <TechnologyAssignments tree={tree} kind="components" id={component.id} readonly={readonly} busy={busy} write={write} compact />
    {Boolean(tree.tagGroups?.length) && <section>
      <h3>Теги</h3>
      <TagAssignments tree={tree} kind="components" id={component.id} readonly={readonly} busy={busy} write={write} compact />
    </section>}
    {links.length > 0 && <section>
      <h3>Связи</h3>
      <ul className="component-links">
        {(showAll ? links : links.slice(0, 3)).map(link => {
          const protocol = protocolLabel(link.protocol)
          return <li key={link.id}><button type="button" onClick={() => onRelationship(link.id)} title={link.name}>
            <span>{link.name}</span>{protocol && <small>{protocol}</small>}
          </button></li>
        })}
      </ul>
      {links.length > 3 && <button type="button" aria-expanded={showAll}
        onClick={() => setShowAll(value => !value)}>{showAll ? 'Свернуть' : 'ещё ' + (links.length - 3)}</button>}
    </section>}
  </div>
}
