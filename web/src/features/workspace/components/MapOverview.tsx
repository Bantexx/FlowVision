import type { ReactNode } from 'react'
import type { DiagramView, Flow, Tree } from '../../../shared/api/types'
import { Icon } from '../../../shared/ui/icons'
import { c4ViewLabel } from '../../../shared/ui/c4Meta'
import { componentVisual, statusMeta } from '../../../shared/ui/componentMeta'
import { plural } from '../../../shared/ui/format'
import { setLinkedHover, useLinkedHover } from '../hoverLink'

export function MapOverview({ view, tree, scopeName, onSelect, onOpenFlows, display }: {
  view: DiagramView
  tree: Tree
  scopeName?: string
  display?: ReactNode
  onSelect: (id: string) => void
  onOpenFlows: () => void
}) {
  const hovered = useLinkedHover()
  const names = new Map(tree.components.map(component => [component.id, component.name]))
  const placed = view.placements.length
  const stepCount = view.flows.reduce((total, flow) => total + flow.steps.length, 0)
  return <div className="inspector-body overview">
    <header className="inspector-head">
      <span className="eyebrow">{view.diagram.viewKind ? c4ViewLabel[view.diagram.viewKind] : 'Обзор карты'}</span>
      <p className="overview-name">{view.diagram.name}</p>
      {scopeName && <p className="muted small">Фокус: {scopeName}</p>}
    </header>

    {display}

    <div className="stat-grid">
      <div className="stat"><b>{placed}</b><span>компонентов</span></div>
      <div className="stat"><b>{view.relationships.length}</b><span>связей</span></div>
      <div className="stat"><b>{view.flows.length}</b><span>{plural(view.flows.length, 'поток', 'потока', 'потоков')}</span></div>
      <div className="stat"><b>{stepCount}</b><span>{plural(stepCount, 'шаг', 'шага', 'шагов')}</span></div>
    </div>

    <section className="inspector-block">
      <div className="block-head"><h3><Icon name="cube" size={14} /> На карте</h3><span className="muted small">{placed}</span></div>
      <div className="overview-list">{view.components.map(component => {
        const kind = componentVisual(component)
        return <button key={component.id} type="button"
          className={'overview-row' + (hovered === component.id ? ' is-linked' : '')}
          onMouseEnter={() => setLinkedHover(component.id)} onMouseLeave={() => setLinkedHover(null)}
          onFocus={() => setLinkedHover(component.id)} onBlur={() => setLinkedHover(null)}
          onClick={() => onSelect(component.id)}>
          <span className="child-glyph" style={{ color: kind.color }}><Icon name={kind.icon} size={13} /></span>
          <span className="child-name">{component.name}</span>
          <span className="status-badge" data-status={component.status}>{statusMeta(component.status).label}</span>
          <Icon name="chevron-right" size={13} />
        </button>
      })}
        {!placed && <p className="muted small">Карточки ещё не размещены.</p>}
      </div>
    </section>

    <section className="inspector-block">
      <div className="block-head"><h3><Icon name="flow" size={14} /> Потоки</h3>
        <button type="button" className="chip-button" onClick={onOpenFlows}>Все потоки<Icon name="chevron-right" size={12} /></button>
      </div>
      {view.flows.length
        ? <div className="overview-list">{view.flows.map((flow: Flow) => <div key={flow.id} className="overview-row is-static">
          <span className="flow-index" title={flow.steps.length + ' шагов'}>{flow.steps.length}</span>
          <span className="child-name">{flow.name}</span>
          <span className="muted small">{names.get(flow.ownerId ?? '') ?? 'Проект'}</span>
        </div>)}</div>
        : <p className="muted small">На этой карте потоки не описаны.</p>}
    </section>

    {!view.diagram.viewKind && <div className="hint-card">
      <Icon name="sparkles" size={16} />
      <div><b>Раскройте состав на месте</b><p>У компонента с дочерними элементами есть счётчик на карточке — нажмите его, чтобы увидеть состав без перехода на другую карту.</p></div>
    </div>}
  </div>
}
