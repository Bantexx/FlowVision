import type { CSSProperties } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { Icon } from '../../../shared/ui/icons'
import { GeometryHandle } from './GeometryHandle'
import type { BlockFlowNode } from './graph'

export function BlockNode({ data, draggable, width, height }: NodeProps<BlockFlowNode>) {
  const style = { '--block-color': data.block.color } as CSSProperties
  const { minimum, previewSize, saveSize } = data
  return <div className={'block-zone' + (draggable ? ' nopan' : '')} style={style}>
    <Handle type="target" position={Position.Left} className="port block-port" />
    <button type="button" className="block-zone-label nopan"
      onClick={event => { event.stopPropagation(); data.onSelect?.(data.block.id) }}
      aria-label={'Блок: ' + data.block.name} title={draggable ? 'Перетащить блок или нажать для просмотра' : undefined}>
      <Icon name="grid" size={15} />
      <span className="block-zone-name">{data.block.name}</span>
      <span className="block-zone-count">{data.count || 'Пустой'}</span>
    </button>
    <span className="block-zone-grip nopan" title="Перетащить блок"><Icon name="grip" size={16} /></span>
    <Handle type="source" position={Position.Right} className="port block-port" />
    {previewSize && saveSize && <GeometryHandle
      label={'Изменить размер блока: ' + data.block.name} className="block-size-handle"
      disabled={data.geometryDisabled}
      value={{ x: width ?? minimum.width, y: height ?? minimum.height }}
      preview={point => previewSize(point && { width: point.x, height: point.y })}
      save={({ x, y }) => saveSize({ width: Math.max(minimum.width, x), height: Math.max(minimum.height, y) })} />}
  </div>
}
