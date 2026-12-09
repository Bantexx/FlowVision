import { Fragment } from 'react'
import type { Component, DiagramView, Tree } from '../../../shared/api/types'
import { Icon } from '../../../shared/ui/icons'

export function DiagramBreadcrumb({ tree, view, projectName, onFocus }: {
  tree: Tree
  view: DiagramView
  projectName: string
  onFocus: (diagramId: string, componentId?: string) => void
}) {
  const byId = new Map(tree.components.map(component => [component.id, component]))
  const detail = new Map(tree.diagrams.filter(diagram => diagram.scopeId).filter(diagram => diagram.isPrimary !== false && diagram.viewKind !== 'SystemContext').map(diagram => [diagram.scopeId!, diagram]))
  const root = view.rootDiagramId ? tree.diagrams.find(diagram => diagram.id === view.rootDiagramId) : undefined
  const chain: Component[] = []
  for (let id = view.diagram.scopeId; id; id = byId.get(id)?.parentId ?? null) {
    const component = byId.get(id)
    if (!component) break
    chain.unshift(component)
  }
  // Проект и система часто называются одинаково — не повторяем.
  if (chain[0]?.name.trim().toLowerCase() === projectName.trim().toLowerCase()) chain.shift()
  const level = view.diagram.scopeId ? chain.length + 1 : 1
  const placed = new Set(view.placements.map(item => item.componentId))

  const current = chain.at(-1)
  const context = current?.c4Type === 'System' && view.diagram.viewKind === 'Containers'
    ? tree.diagrams.find(map => map.scopeId === current.id && map.viewKind === 'SystemContext' && map.isPrimary !== false) : undefined
  const upper = context ?? (current?.parentId ? detail.get(current.parentId) : root)
  return <nav className="canvas-breadcrumb" aria-label="Уровни карты">
    <span className="crumb crumb-project" title={projectName}>{projectName}</span>
    <Icon name="chevron-right" size={12} className="crumb-sep" />
    <button type="button" className="crumb" title="Показать обзор карты"
      onClick={() => onFocus(root?.id ?? view.diagram.id)}
      aria-current={view.diagram.scopeId === null ? 'page' : undefined}>
      <Icon name="map" size={12} />
      {root?.name ?? 'Карта проекта'}
    </button>
    {chain.map(component => {
      const visible = placed.has(component.id) || Boolean(component.parentId && placed.has(component.parentId))
      const containingMap = component.parentId ? detail.get(component.parentId) ?? root : root
      const context = component.c4Type === 'System' ? tree.diagrams.find(map => map.scopeId === component.id && map.viewKind === 'SystemContext' && map.isPrimary) : undefined
      const diagramId = view.diagram.viewKind
        ? (view.diagram.scopeId === component.id ? context?.id ?? containingMap?.id : detail.get(component.id)?.id) ?? root?.id ?? view.diagram.id
        : visible ? view.diagram.id : containingMap?.id ?? view.diagram.id
      const current = view.diagram.scopeId === component.id
      return <Fragment key={component.id}>
        <Icon name="chevron-right" size={12} className="crumb-sep" />
        <button type="button" className="crumb" aria-current={current ? 'page' : undefined}
          title="Показать компонент на карте" onClick={() => onFocus(diagramId, component.id)}>{component.name}</button>
      </Fragment>
    })}
    {view.diagram.viewKind && upper && upper.id !== view.diagram.id && <>
      <button type="button" className="crumb" aria-label="На уровень выше" title="На уровень выше"
        onClick={() => onFocus(upper.id)}>↑</button>
    </>}
    {!view.diagram.viewKind && <span className="crumb-level">Уровень {level}</span>}
  </nav>
}
