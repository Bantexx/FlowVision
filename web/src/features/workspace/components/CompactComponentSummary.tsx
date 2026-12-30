import { type ReactNode } from 'react'
import type { Component, DiagramView, Tree } from '../../../shared/api/types'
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

export function CompactComponentSummary({ component, tree, view, contextQuery, readonly, busy, write, onSelect }: {
  component: Component; tree: Tree; view: DiagramView | null
  contextQuery: string; readonly: boolean; busy: boolean; write: Write
  onSelect: (id: string) => void
}) {
  const parent = tree.components.find(item => item.id === component.parentId)
  const mapCount = tree.diagrams.filter(map => map.scopeId === component.id || map.id === view?.diagram.id
    && view.placements.some(item => item.componentId === component.id)).length
  const binding = useActuality('/' + tree.id + '/components/' + component.id + '/actuality' + contextQuery, tree.revision)?.binding
  const rows: [string, ReactNode][] = [
    ['Родитель', parent ? <button title={parent.name} type="button" onClick={() => onSelect(parent.id)}>{parent.name}</button> : '—'],
    ['Карты', mapCount],
    ['Уровень C4', c4Level(component.c4Type)],
  ]
  if (binding) rows.push(['Код', <a href={codeLink(binding)} target="_blank" rel="noreferrer" title={binding.repository + '/' + binding.path}>{binding.path}</a>])

  return <div className="component-summary">
    {component.description && <section>
      <h3>Описание</h3>
      <p>{component.description}</p>
    </section>}
    <section><h3>Свойства</h3><dl className="component-facts">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>
    <TechnologyAssignments tree={tree} kind="components" id={component.id} readonly={readonly} busy={busy} write={write} compact />
    {Boolean(tree.tagGroups?.length) && <section>
      <h3>Теги</h3>
      <TagAssignments tree={tree} kind="components" id={component.id} readonly={readonly} busy={busy} write={write} compact />
    </section>}
  </div>
}
