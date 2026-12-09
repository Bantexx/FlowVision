import { Handle, Position, type NodeProps } from '@xyflow/react'
import { Icon } from '../../../shared/ui/icons'
import { statusMeta } from '../../../shared/ui/componentMeta'
import type { ContentFlowNode } from './graph'
import { SliceSwatch } from '../components/SliceSwatch'

export function ContentNode({ data }: NodeProps<ContentFlowNode>) {
  const { component, totalChildren } = data
  const status = statusMeta(component.status)
  return <div className="content-node" data-status={component.status}>
    <Handle type="target" position={Position.Left} className="port" />
    <i className="fv-status-dot" title={status.label} />
    <span className="content-node-name" title={component.name}>{data.slice && <SliceSwatch value={data.slice} />}{component.name}</span>
    {totalChildren > 0 && <span className="content-node-count" title={'Внутри: ' + totalChildren}>
      <Icon name="layers" size={11} />{totalChildren}
    </span>}
    <Handle type="source" position={Position.Right} className="port" />
  </div>
}
