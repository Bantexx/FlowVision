import type { CSSProperties } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { c4TypeLabel } from '../../../shared/ui/c4Meta'
import { Icon } from '../../../shared/ui/icons'
import { kindMeta, statusMeta } from '../../../shared/ui/componentMeta'
import type { ComponentFlowNode } from './graph'
import { SliceSwatch } from '../components/SliceSwatch'

export function ComponentNode({ data }: NodeProps<ComponentFlowNode>) {
  const { component, childCount, expanded, incoming, outgoing, onToggle, openDetail, totalChildren } = data
  const kind = kindMeta(component.kind)
  const status = statusMeta(component.status)
  const metadata = [data.ownerPath, ...(data.technologies ?? [])].filter(Boolean).join(' · ')
  const style = { '--node-accent': kind.color } as CSSProperties
  return <>
    <Handle type="target" position={Position.Left} className="port" />
    <Handle id="in-right" type="target" position={Position.Right} className="port is-routing" />
    <Handle id="in-top" type="target" position={Position.Top} className="port is-routing" />
    <Handle id="in-bottom" type="target" position={Position.Bottom} className="port is-routing" />
    <div className={'map-node' + (expanded ? ' is-open' : '')} style={style}>
      <div className="map-node-head">
        <span className="map-node-glyph"><Icon name={kind.icon} size={15} /></span>
        <span className="map-node-copy">
          <span className="map-node-name">{data.slice && <SliceSwatch value={data.slice} />}{component.name}</span>
          <span className={'map-node-desc' + (component.description ? '' : ' is-empty')}>
            {component.description || 'Без описания'}
          </span>
        </span>
        {openDetail && <button type="button" className="nodrag map-node-toggle" aria-label={'Открыть состав: ' + component.name}
          title="Открыть состав" onClick={event => { event.stopPropagation(); openDetail(component.id) }}>
          <Icon name="arrow-up-right" size={15} /><span>{totalChildren}</span>
        </button>}
        {childCount > 0 && <button type="button" className="nodrag map-node-toggle"
          aria-label={(expanded ? 'Свернуть' : 'Развернуть') + ' состав: ' + component.name}
          title={expanded ? 'Свернуть состав' : 'Приблизить и раскрыть состав'}
          aria-expanded={expanded}
          onClick={event => { event.stopPropagation(); onToggle(component.id) }}>
          <Icon name={expanded ? 'zoom-out' : 'zoom-in'} size={15} />
          <span>{childCount}</span>
        </button>}
      </div>
      <div className="map-node-meta">
        <span className="map-node-kind" title={'Входящих: ' + incoming + ', исходящих: ' + outgoing}>{component.c4Type ? c4TypeLabel[component.c4Type] : kind.label}</span>
        {data.showStatus !== false && <span className="status-badge" data-status={component.status} title={status.label}>{status.label}</span>}
      </div>
      {metadata && <div className="map-node-owner" title={metadata}>{metadata}</div>}
      {expanded && <div className="map-node-section">Состав</div>}
    </div>
    <Handle type="source" position={Position.Right} className="port" />
    <Handle id="out-left" type="source" position={Position.Left} className="port is-routing" />
    <Handle id="out-top" type="source" position={Position.Top} className="port is-routing" />
    <Handle id="out-bottom" type="source" position={Position.Bottom} className="port is-routing" />
  </>
}
