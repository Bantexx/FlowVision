import type { CSSProperties } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { Icon } from '../../../shared/ui/icons'
import { kindMeta, statusMeta } from '../../../shared/ui/componentMeta'
import type { ContentFlowNode } from './graph'
import { SliceSwatch } from '../components/SliceSwatch'

export function ContentNode({ data }: NodeProps<ContentFlowNode>) {
  const { component, totalChildren } = data
  const kind = kindMeta(component.kind)
  const status = statusMeta(component.status)
  const style = { '--node-accent': kind.color } as CSSProperties
  return <div className="content-node" style={style}>
    <Handle type="target" position={Position.Left} className="port" />
    <span className="content-node-glyph"><Icon name={kind.icon} size={14} /></span>
    <span className="content-node-copy">
      <span className="content-node-name">{data.slice && <SliceSwatch value={data.slice} />}{component.name}</span>
      <span className="content-node-desc">{kind.label} · {status.label}</span>
    </span>
    {totalChildren > 0 && <span className="content-node-count" title={'Внутри: ' + totalChildren}>
      <Icon name="layers" size={11} />{totalChildren}
    </span>}
    <Handle type="source" position={Position.Right} className="port" />
  </div>
}
