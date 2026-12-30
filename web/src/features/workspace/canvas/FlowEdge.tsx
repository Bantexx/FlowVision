import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { useHoveredEdge, useLinkedHover } from '../hoverLink'
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, useStore, Position, type Edge, type EdgeProps } from '@xyflow/react'
import type { BlockFrame, Point, RelationshipProtocol, RelationshipShape, RelationshipStyle } from '../../../shared/api/types'
import { protocolLabel } from '../../../shared/ui/protocolMeta'
import { GeometryHandle } from './GeometryHandle'
import { SliceSwatch } from '../components/SliceSwatch'
import { noSliceValue, type SliceValue } from './slice'
import { canvasCardBounds } from './graph'
import { LabelLayout } from './labelLayout'

export type FlowEdgeData = {
  label: string
  sourceId?: string
  targetId?: string
  protocol?: RelationshipProtocol
  active: boolean
  dimmed?: boolean
  highlighted?: boolean
  bend?: Point
  presentation?: RelationshipStyle
  automatic?: RelationshipShape
  spread?: number
  saveStyle?: (id: string, style: RelationshipStyle) => Promise<boolean>
  selectEdge?: (id: string) => void
  selected?: boolean
  hovered?: boolean
  geometryDisabled?: boolean
  slice?: SliceValue
}

export const defaultRelationshipStyle = (shape: RelationshipShape): RelationshipStyle =>
  ({ shape, labelFraction: 0.5, labelOffset: 0, routeOffset: null })

const labelFractionShifts = [
  0, -0.05, 0.05, -0.1, 0.1, -0.15, 0.15, -0.2, 0.2,
  -0.25, 0.25, -0.3, 0.3, -0.35, 0.35, -0.4, 0.4, -0.45, 0.45,
]
const labelOffsets = [8, -8, 16, -16]
const cardGap = 6

function overlaps(a: BlockFrame, b: BlockFrame, gap: number) {
  return a.x + a.width + gap > b.x && a.x < b.x + b.width + gap
    && a.y + a.height + gap > b.y && a.y < b.y + b.height + gap
}

function sameBounds(previous: BlockFrame[], next: BlockFrame[]) {
  return previous.length === next.length && previous.every(({ x, y, width, height }, index) => {
    const card = next[index]
    return x === card.x && y === card.y && width === card.width && height === card.height
  })
}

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
  const hoveredEdge = useHoveredEdge()
  const edgeHovered = hoveredEdge === id
  const hoveredNode = useLinkedHover()
  const lit = hoveredNode ? data?.sourceId === hoveredNode || data?.targetId === hoveredNode : data?.highlighted
  const faded = Boolean(hoveredNode) && !lit
  const zoom = useStore(state => state.transform[2])
  const cards = useStore(canvasCardBounds, sameBounds)
  const layout = useContext(LabelLayout)
  const metric = useRef<SVGPathElement>(null)
  const labelButton = useRef<HTMLButtonElement>(null)
  const [placement, setPlacement] = useState<{ point: Point; fraction?: number; collision: boolean; offset?: number; visible: boolean }>()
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
    sourceX: sx, sourceY: sy, targetX: tx, targetY: ty, sourcePosition, targetPosition, borderRadius: 6,
    centerX: vertical ? undefined : midX + route, centerY: vertical ? midY + route : undefined,
  })
  const old = { x: labelX + (data?.bend?.x ?? 0), y: labelY + (data?.bend?.y ?? 0) }
  const path = shape === 'Straight' ? `M ${sx},${sy} L ${tx},${ty}`
    : shape === 'Orthogonal' ? legacyPath
      : shape === 'Curve' ? `M ${sx},${sy} C ${c1.x},${c1.y} ${c2.x},${c2.y} ${tx},${ty}`
        : data?.bend ? `M ${sourceX},${sourceY} Q ${sourceX + 30},${sourceY} ${old.x},${old.y} Q ${targetX - 30},${targetY} ${targetX},${targetY}`
          : legacyPath
  const preserveLegacyLabel = shape === 'Legacy' && Boolean(data?.bend) && !data?.presentation

  const selected = data?.selected
  const protocol = data?.protocol ? protocolLabel(data.protocol) : ''
  const fullLabel = [protocol.trim(), data?.label?.trim()].filter(Boolean).join(' · ')
  const characters = Array.from(fullLabel)
  const shortLabel = characters.length > 24 ? characters.slice(0, 23).join('').trimEnd() + '…' : fullLabel
  const revealed = Boolean(selected || edgeHovered || labelPreview || data?.highlighted)
  useLayoutEffect(() => {
    const svg = metric.current
    const button = labelButton.current
    if (!svg?.getTotalLength || !button || !layout) return
    const length = svg.getTotalLength()
    const at = (fraction: number) => positionAlong(svg, length, fraction, labelOffset)
    const preferred = labelPreview ?? (preserveLegacyLabel ? { x: old.x, y: old.y } : at(labelFraction))
    const candidates = [{ point: preferred, fraction: preserveLegacyLabel ? undefined : labelFraction, offset: 0 }]
    if (!labelPreview) {
      const anchors = labelFractionShifts.map(delta => labelFraction + delta)
        .filter(fraction => fraction > 0 && fraction < 1)
        .map(fraction => ({ ...at(fraction), fraction }))
      for (const anchor of anchors) candidates.push({ point: anchor, fraction: anchor.fraction, offset: 0 })
      for (const offset of labelOffsets) {
        for (const anchor of anchors) candidates.push({
          point: { x: anchor.x + anchor.normal.x * offset / zoom, y: anchor.y + anchor.normal.y * offset / zoom },
          fraction: anchor.fraction, offset,
        })
      }
    }
    const unregister = layout.register(id, (occupied, reveal) => {
      if (reveal ? !revealed : zoom < 0.8) {
        if (!reveal) setPlacement({ point: preferred, collision: false, visible: false })
        return
      }
      // Measure the entire background in graph units, independent of when the zoom transform paints.
      const width = button.offsetWidth + 0.5
      const height = button.offsetHeight + 0.5
      const boxAt = ({ x, y }: Point) => ({ x: x - width / 2, y: y - height / 2, width, height })
      const blocked = (point: Point) => {
        const box = boxAt(point)
        return cards.some(card => overlaps(box, card, cardGap / zoom))
          || occupied.some(label => overlaps(box, label, 4 / zoom))
      }
      const candidate = candidates.find(({ point }) => !blocked(point))
      if (candidate) {
        setPlacement({ ...candidate, collision: candidate !== candidates[0], visible: true })
        return boxAt(candidate.point)
      }
      if (!reveal) {
        setPlacement({ point: preferred, collision: true, visible: false })
        return
      }
      // Keep the hover fallback clear of both cards and labels.
      const { x, y } = preferred
      const padding = height / 2 + (cardGap + 1) / zoom
      const safeY = [...cards, ...occupied].flatMap(box => [box.y - padding, box.y + box.height + padding])
        .sort((a, b) => Math.abs(a - y) - Math.abs(b - y))
        .find(candidate => !blocked({ x, y: candidate }))
      if (safeY === undefined) return
      const point = { x, y: safeY }
      setPlacement({ point, collision: true, visible: true })
      return boxAt(point)
    })
    const observer = new ResizeObserver(layout.schedule)
    observer.observe(button)
    return () => { observer.disconnect(); unregister() }
  }, [id, layout, path, labelFraction, labelOffset, preserveLegacyLabel, old.x, old.y, labelPreview, cards, zoom, fullLabel, revealed, data?.saveStyle])

  const point = placement?.point ?? { x: midX, y: midY }
  const labelClass = 'edge-label' + (data?.active || selected ? ' is-active' : '') + (lit ? ' is-lit' : '') + (faded ? ' is-faded' : '')
    + (data?.dimmed ? ' is-dimmed' : '') + (edgeHovered ? ' is-hovered' : '')
  const translate = (point: Point) => ({ transform: `translate(-50%, -50%) translate(${point.x}px,${point.y}px)` })
  const label = <>{data?.slice && <SliceSwatch value={data.slice} />}
    {shortLabel}
  </>
  const labelStyle = { ...translate(point), left: 0, top: 0, visibility: placement?.visible ? 'visible' as const : 'hidden' as const }
  const edgeStyle = data?.slice && data.slice !== noSliceValue && !data.active && !selected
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
    <path ref={metric} d={path} fill="none" stroke="none" aria-hidden="true"
      data-label-fraction={placement?.fraction} data-label-collision={placement?.collision} data-label-offset={placement?.offset} />
    <BaseEdge id={id} path={path} markerStart={markerStart} markerEnd={markerEnd} style={edgeStyle} interactionWidth={28}
      className={'flow-edge' + (data?.active || selected ? ' is-active' : '') + (lit ? ' is-lit' : '') + (faded ? ' is-faded' : '') + (edgeHovered ? ' is-hovered' : '')} />
    <EdgeLabelRenderer>
      {fullLabel && (data?.saveStyle
        ? <GeometryHandle ref={labelButton} label={'Переместить подпись: ' + data.label} title={fullLabel} className={labelClass}
          style={labelStyle} disabled={data.geometryDisabled} value={point} preview={setLabelPreview}
          save={next => void moveLabel(next)} activate={() => data.selectEdge?.(id)}>{label}</GeometryHandle>
        : <button ref={labelButton} type="button" className={labelClass + ' nodrag nopan'} style={labelStyle}
          aria-label={fullLabel} title={fullLabel} onClick={event => { event.stopPropagation(); data?.selectEdge?.(id) }}>{label}</button>)}
      {selected && data?.saveStyle && (shape === 'Curve' || shape === 'Orthogonal') && routeHandle()}
      {selected && data?.saveStyle && shape === 'Curve' && routeHandle(true)}
    </EdgeLabelRenderer>
  </>
}
