import type { CSSProperties } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { iconFor, infrastructureLogo } from '../../../shared/ui/techIcons'
import { Icon } from '../../../shared/ui/icons'
import { componentVisual, statusMeta } from '../../../shared/ui/componentMeta'
import type { ComponentFlowNode } from './graph'
import { SliceSwatch } from '../components/SliceSwatch'
import { useLinkedHover } from '../hoverLink'

export function ComponentNode({ data }: NodeProps<ComponentFlowNode>) {
  const { component, childCount, expanded, onToggle, openDetail, totalChildren, technologies = [], moreChildren, showMore } = data
  const hovered = useLinkedHover()
  const linked = hovered === component.id
  const dimmed = Boolean(hovered) && !linked && hovered !== null && !data.neighbors?.has(hovered)
  const kind = componentVisual(component)
  const status = statusMeta(component.status)
  const infrastructure = component.c4Type === 'DataStore' || component.kind === 'Storage' ? 'storage'
    : component.kind === 'Queue' ? 'queue' : undefined
  const logo = infrastructure ? infrastructureLogo([component.name], 'storage')
    ?? infrastructureLogo([component.name], 'queue')
    ?? infrastructureLogo(technologies, infrastructure) : undefined
  const badges = logo
    ? technologies.filter(name => !(['storage', 'queue'] as const).some(group => infrastructureLogo([name], group)?.key === logo.key))
    : technologies
  const style = { '--node-accent': kind.color, '--fv-i': data.order ?? 0 } as CSSProperties
  return <>
    <Handle type="target" position={Position.Left} className="port" />
    <Handle id="in-right" type="target" position={Position.Right} className="port is-routing" />
    <Handle id="in-top" type="target" position={Position.Top} className="port is-routing" />
    <Handle id="in-bottom" type="target" position={Position.Bottom} className="port is-routing" />
    <div className={'map-node' + (expanded ? ' is-open' : '') + (linked ? ' is-linked-card' : '') + (dimmed ? ' is-hover-dim' : '')}
      data-status={component.status} style={style}>
      <div className="map-node-head">
        <span className="map-node-glyph" data-logo={logo?.key} title={logo?.title ?? kind.label}>
          {logo ? iconFor(logo.title) : <Icon name={kind.icon} size={18} />}
        </span>
        <div className="map-node-heading">
          <span className="map-node-name" title={component.name}>{data.slice && <SliceSwatch value={data.slice} />}{component.name}</span>
          <span className="map-node-kind">{kind.label}</span>
        </div>
        {openDetail && <button type="button" className="nodrag map-node-toggle" aria-label={'Открыть состав: ' + component.name}
          title="Открыть карту состава" onClick={event => { event.stopPropagation(); openDetail(component.id) }}>
          <Icon name="arrow-up-right" size={13} />
        </button>}
        {totalChildren > 0 && <button type="button" className="nodrag map-node-toggle"
          aria-label={(expanded ? 'Свернуть' : 'Развернуть') + ' состав: ' + component.name}
          aria-expanded={childCount ? expanded : undefined} disabled={!childCount}
          onClick={event => {
            event.stopPropagation()
            onToggle(component.id)
          }}>
          <Icon name="layers" size={13} /><span>{totalChildren}</span>
        </button>}
      </div>
      {!expanded && component.description && <p className="map-node-desc" title={component.description}>{component.description}</p>}
      <div className="map-node-meta">
        <div className="map-node-technologies">
          {badges.slice(0, 3).map((name, index) => <span key={index}>{iconFor(name)}</span>)}
          {badges.length > 3 && <span title={badges.slice(3).join(', ')}>+{badges.length - 3}</span>}
        </div>
        {data.showStatus !== false && <span className="map-node-status" data-status={component.status}>
          <i className="fv-status-dot" />{status.short}
        </span>}
      </div>
      {expanded && Boolean(moreChildren) && <button type="button" className="nodrag map-node-more"
        onClick={event => { event.stopPropagation(); showMore?.() }}>ещё {moreChildren}</button>}
    </div>
    <Handle type="source" position={Position.Right} className="port" />
    <Handle id="out-left" type="source" position={Position.Left} className="port is-routing" />
    <Handle id="out-top" type="source" position={Position.Top} className="port is-routing" />
    <Handle id="out-bottom" type="source" position={Position.Bottom} className="port is-routing" />
  </>
}
