import { useLayoutEffect, useRef, useState } from 'react'
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, Position, type Edge, type EdgeProps } from '@xyflow/react'
import type { Point, RelationshipProtocol, RelationshipShape, RelationshipStyle } from '../../../shared/api/types'
import { protocolLabel } from '../../../shared/ui/protocolMeta'
import { GeometryHandle } from './GeometryHandle'
import { SliceSwatch } from '../components/SliceSwatch'
import { noSliceValue, type SliceValue } from './slice'

export type FlowEdgeData = {
  label: string
  protocol?: RelationshipProtocol
  active: boolean
  dimmed?: boolean
  bend?: Point
  presentation?: RelationshipStyle
  automatic?: RelationshipShape
  spread?: number
  saveStyle?: (id: string, style: RelationshipStyle) => Promise<boolean>
  selectEdge?: (id: string) => void
  selected?: boolean
  geometryDisabled?: boolean
  slice?: SliceValue
}

export const defaultRelationshipStyle = (shape: RelationshipShape): RelationshipStyle =>
  ({ shape, labelFraction: 0.5, labelOffset: 0, routeOffset: null })

function positionAlong(path: SVGPathElement, length: number, fraction: number, offset = 0) {
  const at = length * fraction
  const point = path.getPointAtLength(at)
  const before = path.getPointAtLength(Math.max(0, at - 1))
  const after = path.getPointAtLength(Math.min(length, at + 1))
  const norm = Math.hypot(after.x - before.x, after.y - before.y) || 1
  const normal = { x: (before.y - after.y) / norm, y: (after.x - before.x) / norm }
  return { x: point.x + normal.x * offset, y: point.y + normal.y * offset, normal }
}

export function FlowEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data,
  markerStart, markerEnd, style }: EdgeProps<Edge<FlowEdgeData>>) {
  const metric = useRef<SVGPathElement>(null)
  const [anchor, setAnchor] = useState<Point>()
  const [labelPreview, setLabelPreview] = useState<Point | null>(null)
  const [routePreview, setRoutePreview] = useState<{ end: boolean; value: number }>()
  const presentation = data?.presentation ?? defaultRelationshipStyle(data?.automatic ?? 'Legacy')
  const { shape, labelFraction, labelOffset } = presentation
  const spread = shape === 'Legacy' ? 0 : data?.spread ?? 0
  const vertical = sourcePosition === Position.Top || sourcePosition === Position.Bottom
  const sx = sourceX + (vertical ? spread : 0)
  const tx = targetX + (vertical ? spread : 0)
  const sy = sourceY + (vertical ? 0 : spread)
  const ty = targetY + (vertical ? 0 : spread)
  const midX = (sx + tx) / 2
  const midY = (sy + ty) / 2
  const route = (routePreview?.end === false ? routePreview.value : presentation.routeOffset) ?? 0
  const routeEnd = (routePreview?.end ? routePreview.value : presentation.routeOffsetEnd) ?? 0
  const tangent = Math.max(35, Math.abs(vertical ? ty - sy : tx - sx) * 0.45)
  const direction = sourcePosition === Position.Left || sourcePosition === Position.Top ? -1 : 1
  const delta = tangent * direction
  const c1 = vertical ? { x: sx + route, y: sy + delta } : { x: sx + delta, y: sy + route }
  const c2 = vertical ? { x: tx + routeEnd, y: ty - delta } : { x: tx - delta, y: ty + routeEnd }
  const [legacyPath, labelX, labelY] = getSmoothStepPath({
    sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 18,
  })
  const old = { x: labelX + (data?.bend?.x ?? 0), y: labelY + (data?.bend?.y ?? 0) }
  const path = shape === 'Straight' ? `M ${sx},${sy} L ${tx},${ty}`
    : shape === 'Orthogonal' ? vertical ? `M ${sx},${sy} V ${midY + route} H ${tx} V ${ty}`
      : `M ${sx},${sy} H ${midX + route} V ${ty} H ${tx}`
      : shape === 'Curve' ? `M ${sx},${sy} C ${c1.x},${c1.y} ${c2.x},${c2.y} ${tx},${ty}`
        : data?.bend ? `M ${sourceX},${sourceY} Q ${sourceX + 30},${sourceY} ${old.x},${old.y} Q ${targetX - 30},${targetY} ${targetX},${targetY}`
          : legacyPath
  const preserveLegacyLabel = shape === 'Legacy' && !data?.presentation

  useLayoutEffect(() => {
    if (preserveLegacyLabel || !metric.current?.getTotalLength) return
    const length = metric.current.getTotalLength()
    if (length > 0) setAnchor(positionAlong(metric.current, length, labelFraction, labelOffset))
  }, [path, labelFraction, labelOffset, preserveLegacyLabel])

  const point = labelPreview ?? (preserveLegacyLabel ? old : anchor ?? { x: midX, y: midY })
  const selected = data?.selected
  const labelClass = 'edge-label' + (data?.active || selected ? ' is-active' : '') + (data?.dimmed ? ' is-dimmed' : '')
  const translate = (point: Point) => ({ transform: `translate(-50%, -50%) translate(${point.x}px,${point.y}px)` })
  const protocol = data?.protocol && data.protocol !== 'Other'
    ? <span className={'edge-protocol is-' + data.protocol.toLowerCase()}>{protocolLabel(data.protocol)}</span>
    : null
  const label = <>{data?.slice && <SliceSwatch value={data.slice} />}{protocol}{data?.label}</>
  const edgeStyle = data?.slice && data.slice !== noSliceValue && !data.active
    ? { ...style, stroke: data.slice.color } : style

  async function moveLabel(next: Point) {
    const svg = metric.current
    if (!svg || !data?.saveStyle) return
    const length = svg.getTotalLength()
    if (!length) return
    let closest = 0
    let distance = Infinity
    const samples = Math.max(32, Math.min(256, Math.ceil(length / 4)))
    for (let index = 0; index <= samples; index++) {
      const candidate = svg.getPointAtLength(length * index / samples)
      const difference = Math.hypot(next.x - candidate.x, next.y - candidate.y)
      if (difference < distance) { closest = index / samples; distance = difference }
    }
    const onPath = positionAlong(svg, length, closest)
    const offset = (next.x - onPath.x) * onPath.normal.x + (next.y - onPath.y) * onPath.normal.y
    setLabelPreview(next)
    try { await data.saveStyle(id, { ...presentation, labelFraction: closest, labelOffset: offset }) }
    finally { setLabelPreview(null) }
  }

  function routeHandle(end = false) {
    const position = shape === 'Orthogonal' ? (vertical ? { x: midX, y: midY + route } : { x: midX + route, y: midY })
      : end ? c2 : c1
    const alongX = shape === 'Orthogonal' ? !vertical : vertical
    const origin = shape === 'Orthogonal' ? (vertical ? midY : midX) : vertical ? (end ? tx : sx) : (end ? ty : sy)
    const offsetAt = (point: Point) => (alongX ? point.x : point.y) - origin
    async function move(offset: number | null) {
      setRoutePreview({ end, value: offset ?? 0 })
      try { await data?.saveStyle?.(id, { ...presentation, [end ? 'routeOffsetEnd' : 'routeOffset']: offset }) }
      finally { setRoutePreview(undefined) }
    }
    return <GeometryHandle label={shape === 'Orthogonal' ? 'Сместить сегмент' : end
      ? 'Управляющая точка у получателя' : 'Управляющая точка у источника'}
      className="edge-route-handle" style={translate({ x: position.x + (alongX ? 0 : 24), y: position.y + (alongX ? 24 : 0) })}
      disabled={data?.geometryDisabled} value={position}
      preview={next => setRoutePreview(next ? { end, value: offsetAt(next) } : undefined)}
      save={next => void move(offsetAt(next))} reset={() => void move(null)} />
  }

  return <>
    <path ref={metric} d={path} fill="none" stroke="none" aria-hidden="true" />
    <BaseEdge id={id} path={path} markerStart={markerStart} markerEnd={markerEnd} style={edgeStyle} interactionWidth={28}
      className={data?.active || selected ? 'flow-edge is-active' : 'flow-edge'} />
    {data?.label && <EdgeLabelRenderer>
      {data.saveStyle
        ? <GeometryHandle label={'Переместить подпись: ' + data.label} className={labelClass}
          style={translate(point)} disabled={data.geometryDisabled} value={point} preview={setLabelPreview}
          save={next => void moveLabel(next)} activate={() => data.selectEdge?.(id)}>{label}</GeometryHandle>
        : <button type="button" className={labelClass + ' nodrag nopan'} style={translate(point)}
          onClick={event => { event.stopPropagation(); data.selectEdge?.(id) }}>{label}</button>}
      {selected && data.saveStyle && (shape === 'Curve' || shape === 'Orthogonal') && routeHandle()}
      {selected && data.saveStyle && shape === 'Curve' && routeHandle(true)}
    </EdgeLabelRenderer>}
  </>
}
