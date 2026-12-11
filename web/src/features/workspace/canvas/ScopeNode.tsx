import type { NodeProps } from '@xyflow/react'
import { Icon } from '../../../shared/ui/icons'
import type { ScopeFlowNode } from './graph'

/** Boundary of the focused element on a composition map: the frame sits behind the cards and never takes input. */
export function ScopeNode({ data }: NodeProps<ScopeFlowNode>) {
  return <div className="scope-zone" aria-hidden="true">
    <div className="scope-zone-label">
      <Icon name="layers" size={13} />
      <span className="scope-zone-name">{data.name}</span>
      <span className="scope-zone-level">{data.level}</span>
      <span className="scope-zone-count">{data.count}</span>
    </div>
  </div>
}
