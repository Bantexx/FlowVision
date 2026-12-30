import { Handle, Position, type NodeProps } from '@xyflow/react'
import { Icon } from '../../../shared/ui/icons'
import { componentVisual, statusMeta } from '../../../shared/ui/componentMeta'
import type { ContentFlowNode } from './graph'
import { SliceSwatch } from '../components/SliceSwatch'

export function ContentNode({ data }: NodeProps<ContentFlowNode>) {
  const { component, totalChildren } = data
  const status = statusMeta(component.status)
  const visual = componentVisual(component)
  return <div className="content-node" data-status={component.status}>
    <Handle type="target" position={Position.Left} className="port" />
    <Icon className="content-node-glyph" name={visual.icon} size={13} style={{ color: visual.color }} />
    <i className="fv-status-dot" title={status.label} />
    <span className="content-node-name" title={component.name}>{data.slice && <SliceSwatch value={data.slice} />}{component.name}</span>
    {totalChildren > 0 && <span className="content-node-count" title={'Внутри: ' + totalChildren}>
      <Icon name="layers" size={11} />{totalChildren}
    </span>}
    <Handle type="source" position={Position.Right} className="port" />
  </div>
}
