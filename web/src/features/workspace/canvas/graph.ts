import { MarkerType, type Edge, type Node, type ReactFlowState } from '@xyflow/react'
import type { Block, BlockFrame, Component, DiagramView, Point, RelationshipProtocol, RelationshipStyle, Size } from '../../../shared/api/types'
import { c4ViewLabel } from '../../../shared/ui/c4Meta'
import type { FlowEdgeData } from './FlowEdge'
import { noSliceValue, type MapSlice, type SliceValue } from './slice'
import { settleDirection, settleSide } from './edgeSides'

export type ComponentNodeData = {
  component: Component
  childCount: number
  /** Соседи по связям на этой карте. */
  neighbors?: Set<string>
  totalChildren: number
  expanded: boolean
  onToggle: (id: string) => void
  openDetail?: (id: string) => void
  moreChildren?: number
  showMore?: () => void
  showStatus?: boolean
  technologies?: string[]
  slice?: SliceValue
  /** Порядковый номер карточки на карте: задаёт задержку появления. */
  order?: number
}

export type ContentNodeData = {
  component: Component
  totalChildren: number
  slice?: SliceValue
}

export type BlockNodeData = {
  block: Block
  count: number
  onSelect?: (id: string) => void
  minimum: Size
  previewSize?: (size: Size | null) => void
  saveSize?: (size: Size) => void
  geometryDisabled?: boolean
}

export type ComponentFlowNode = Node<ComponentNodeData, 'component'>
export type ContentFlowNode = Node<ContentNodeData, 'content'>
export type BlockFlowNode = Node<BlockNodeData, 'block'>

export type ScopeNodeData = {
  name: string
  /** «Контейнеры системы · L2» и подобные подписи уровня. */
  level: string
  count: number
}

export type ScopeFlowNode = Node<ScopeNodeData, 'scope'>

export const NODE_WIDTH = 236
export const NODE_HEIGHT = 104
export const CONTAINER_WIDTH = NODE_WIDTH
export const ROW_HEIGHT = 24
export const CHILD_TOP = 76
export const CHILD_INSET = 10
export const BLOCK_INSET = 18
export const BLOCK_HEADER = 34
/** Boundary of the focused element on a composition map. */
export const SCOPE_INSET = 24
export const SCOPE_HEADER = 36

export function canvasCardBounds({ nodeLookup }: ReactFlowState): BlockFrame[] {
  return Array.from(nodeLookup.values()).flatMap(node =>
    !node.hidden && (node.type === 'component' || node.type === 'content')
      ? [{ ...node.internals.positionAbsolute,
        width: node.measured.width ?? node.width ?? 0, height: node.measured.height ?? node.height ?? 0 }]
      : [])
}

export const containerHeight = (rows: number) =>
  Math.max(NODE_HEIGHT, CHILD_TOP + rows * ROW_HEIGHT + 8)

export type ProtocolFilter = RelationshipProtocol | 'All'

export type GraphInput = {
  view: DiagramView
  /** All components of the project, used to reveal contents without leaving the map. */
  components: Component[]
  blocks?: Block[]
  selected: string | null
  activeStep: string | null
  expanded: ReadonlySet<string>
  showAllChildren?: ReadonlySet<string>
  onShowMore?: (id: string) => void
  accent?: string
  protocol?: ProtocolFilter
  slice?: MapSlice
  showStatuses?: boolean
  technologyNames?: ReadonlyMap<string, string[]>
  onToggle: (id: string) => void
  openDetail?: (id: string) => void
  onSelectBlock?: (id: string) => void
  positions?: Readonly<Record<string, Point>>
  sizePreview?: { id: string; size: Size }
  previewSize?: (id: string, size: Size | null) => void
  saveSize?: (id: string, size: Size) => void
  saveStyle?: (id: string, style: RelationshipStyle) => Promise<boolean>
  selectEdge?: (id: string) => void
  selectedEdge?: string
  geometryDisabled?: boolean
}

/**
 * Builds the canvas model: block zones, placed components, inline contents of
 * expanded components and the visible directed relationships between them.
 */
export function toGraph({ view, components, blocks = [], selected, activeStep, expanded, showAllChildren, onShowMore, accent = '#2F5BD8', slice,
  protocol = 'All', showStatuses, technologyNames, onToggle, openDetail, onSelectBlock, positions = {}, sizePreview, previewSize, saveSize, saveStyle, selectEdge, selectedEdge, geometryDisabled }: GraphInput) {
  const relationships = view.relationships.filter(relationship => protocol === 'All' || relationship.protocol === protocol)
  const byId = new Map(components.map(component => [component.id, component]))
  const children = new Map<string, Component[]>()
  for (const component of components) {
    if (!component.parentId) continue
    const branch = children.get(component.parentId)
    if (branch) branch.push(component)
    else children.set(component.parentId, [component])
  }

  const placed = new Set(view.placements.map(placement => placement.componentId))
  const related = new Set<string>()
  if (selected) {
    related.add(selected)
    for (let ancestor = byId.get(selected)?.parentId; ancestor; ancestor = byId.get(ancestor)?.parentId) related.add(ancestor)
    const stack = [selected]
    while (stack.length) {
      for (const child of children.get(stack.pop()!) ?? []) { related.add(child.id); stack.push(child.id) }
    }
    for (const relationship of relationships) {
      if (relationship.sourceId === selected) related.add(relationship.targetId)
      if (relationship.targetId === selected) related.add(relationship.sourceId)
    }
  }

  const active = relationships.find(relationship => relationship.id === activeStep)
  const activeIds = new Set(active ? [active.sourceId, active.targetId] : [])
  const inlineById = new Map<string, { children: Component[]; more: number }>()
  for (const id of expanded) {
    const available = (children.get(id) ?? []).filter(child => !placed.has(child.id))
    const limit = onShowMore && !showAllChildren?.has(id) ? 4 : available.length
    inlineById.set(id, { children: available.slice(0, limit), more: Math.max(0, available.length - limit) })
  }
  const shifts = resolveShifts(view, inlineById)
  const nodes: (ComponentFlowNode | ContentFlowNode)[] = []
  // Соседи по связям в терминах компонентов: нужны карточкам для подсветки наведения.
  const adjacency = new Map<string, Set<string>>()
  for (const relationship of view.relationships) {
    const { sourceId, targetId } = relationship
    if (!adjacency.has(sourceId)) adjacency.set(sourceId, new Set())
    if (!adjacency.has(targetId)) adjacency.set(targetId, new Set())
    adjacency.get(sourceId)!.add(targetId)
    adjacency.get(targetId)!.add(sourceId)
  }

  const cards: ComponentFlowNode[] = []
  for (const placement of view.placements) {
    const component = byId.get(placement.componentId) ?? view.components.find(item => item.id === placement.componentId)
    if (!component) continue
    const available = (children.get(component.id) ?? []).filter(child => !placed.has(child.id))
    const composition = inlineById.get(component.id)
    const inline = composition?.children ?? []
    const more = composition?.more ?? 0
    const isOpen = inline.length > 0
    const x = placement.x
    const y = placement.y + (shifts.get(placement.componentId) ?? 0)
    const classes = [
      activeIds.has(component.id) ? 'node-highlight' : '',
      selected && !related.has(component.id) && selected !== component.blockId ? 'is-dimmed' : '',
      isOpen ? 'is-open' : '',
      component.status === 'Removed' ? 'is-removed' : '',
    ].filter(Boolean).join(' ')
    const width = isOpen ? CONTAINER_WIDTH : NODE_WIDTH
    const height = isOpen ? containerHeight(inline.length + Number(more > 0)) : NODE_HEIGHT

    const card: ComponentFlowNode = {
      id: component.id,
      type: 'component',
      position: { x, y },
      data: {
        component,
        slice: slice && (slice.components.get(component.id) ?? noSliceValue),
        childCount: available.length,
        moreChildren: more,
        showMore: onShowMore && (() => onShowMore(component.id)),
        openDetail: component.c4Type && component.c4Type !== 'Person' ? openDetail : undefined,
        totalChildren: (children.get(component.id) ?? []).length,
        showStatus: showStatuses,
        // Соседи по связям: наведение на объект приглушает несвязанные карточки.
        neighbors: adjacency.get(component.id),
        technologies: technologyNames?.get(component.id),
        expanded: isOpen,
        onToggle,
        order: cards.length,
      },
      ariaLabel: component.name,
      className: classes,
      selected: component.id === selected,
      zIndex: 1,
      width,
      height,
      style: { width, height },
    }
    cards.push(card)
    nodes.push(card)

    inline.forEach((child, index) => {
      nodes.push({
        id: child.id,
        type: 'content',
        parentId: component.id,
        extent: 'parent',
        expandParent: false,
        draggable: false,
        position: { x: CHILD_INSET, y: CHILD_TOP + index * ROW_HEIGHT },
        data: { component: child, totalChildren: (children.get(child.id) ?? []).length,
          slice: slice && (slice.components.get(child.id) ?? noSliceValue) },
        ariaLabel: child.name,
        selected: child.id === selected,
        className: [
          activeIds.has(child.id) ? 'node-highlight' : '',
          selected && !related.has(child.id) ? 'is-dimmed' : '',
        ].filter(Boolean).join(' '),
        zIndex: 2,
        width: CONTAINER_WIDTH - CHILD_INSET * 2,
        height: ROW_HEIGHT,
        style: { width: CONTAINER_WIDTH - CHILD_INSET * 2, height: ROW_HEIGHT },
      })
    })
  }

  const blockLayout = buildBlocks(cards, blocks, view.blockPlacements ?? [], shifts, selected, onSelectBlock)
  const blockNodes = blockLayout.map(({ node }) => node)
  const blockSizes = new Map(view.blockSizes?.map(size => [size.blockId, size]))
  const blockOrigins = new Map<string, Point>()
  const blockFrames = new Map<string, BlockFrame>()
  const blocksById = new Map<string, BlockFlowNode>()
  for (const { node, frame } of blockLayout) {
    const { id } = node.data.block
    const savedSize = blockSizes.get(id)
    blockFrames.set(id, {
      ...frame, width: Math.max(frame.width, savedSize?.width ?? 0), height: Math.max(frame.height, savedSize?.height ?? 0),
    })
    const size = sizePreview?.id === id ? sizePreview.size : savedSize
    if (size) {
      node.width = Math.max(node.data.minimum.width, size.width)
      node.height = Math.max(node.data.minimum.height, size.height)
      node.style = { width: node.width, height: node.height }
    }
    if (previewSize && saveSize) {
      node.data.previewSize = size => previewSize(id, size)
      node.data.saveSize = size => saveSize(id, size)
      node.data.geometryDisabled = geometryDisabled
    }
    blockOrigins.set(node.id, node.position)
    node.position = positions[node.id] ?? node.position
    blocksById.set(id, node)
  }
  for (const card of cards) {
    const blockId = card.data.component.blockId
    const block = blockId ? blocksById.get(blockId) : undefined
    const origin = block && blockOrigins.get(block.id)
    card.position = positions[card.id] ?? card.position
    if (!block || !origin) continue
    const { x, y } = block.position
    card.position = { x: card.position.x + x - origin.x, y: card.position.y + y - origin.y }
    card.extent = [
      [x + BLOCK_INSET, y + BLOCK_HEADER],
      [x + (block.width ?? 0) - BLOCK_INSET, y + (block.height ?? 0) - BLOCK_INSET],
    ]
  }
  const scopeNode = buildScope(view, cards, byId)
  const endpointIds = new Map([
    ...nodes.map(node => [node.id, node.id] as const),
    ...blockNodes.map(node => [node.data.block.id, node.id] as const),
  ])
  const cardById = new Map(cards.map(card => [card.id, card]))
  const bends = new Map(view.relationshipBends?.map(bend => [bend.relationshipId, { x: bend.x, y: bend.y }]))
  const styles = new Map(view.relationshipStyles?.map(style => [style.relationshipId, style]))
  const parallelKey = (source: string, target: string) => [source, target].sort().join('/')
  const parallel = new Map<string, string[]>()
  for (const relationship of view.relationships) {
    const key = parallelKey(relationship.sourceId, relationship.targetId)
    const ids = parallel.get(key) ?? []
    ids.push(relationship.id)
    parallel.set(key, ids)
  }
  for (const ids of parallel.values()) ids.sort()

  const edges: Edge<FlowEdgeData>[] = relationships
    .filter(relationship => endpointIds.has(relationship.sourceId) && endpointIds.has(relationship.targetId))
    .map(relationship => {
      const isActive = relationship.id === activeStep
      const dimmed = Boolean(selected) && !(related.has(relationship.sourceId) && related.has(relationship.targetId))
      const value = slice && (slice.relationships.get(relationship.id) ?? noSliceValue)
      const style = styles.get(relationship.id)
      const automatic = bends.has(relationship.id) ? 'Legacy' : 'Orthogonal'
      const source = cardById.get(relationship.sourceId)
      const target = cardById.get(relationship.targetId)
      let sourceHandle: string | undefined
      let targetHandle: string | undefined
      if (source && target && (style?.shape ?? automatic) !== 'Legacy') {
        const dx = target.position.x - source.position.x
        const dy = target.position.y - source.position.y
        // Гистерезис: пока перетаскиваемая карточка не пересекла диагональ с запасом,
        // связь держит прежнюю сторону, иначе линия «прыгает» между вариантами маршрута.
        const axis = settleSide(relationship.id, dx, dy)
        if (axis === 'v') {
          const down = settleDirection(relationship.id + ':v', dy)
          sourceHandle = down ? 'out-bottom' : 'out-top'
          targetHandle = down ? 'in-top' : 'in-bottom'
        } else if (settleDirection(relationship.id + ':h', dx) < 0) {
          sourceHandle = 'out-left'
          targetHandle = 'in-right'
        }
      }
      const ids = parallel.get(parallelKey(relationship.sourceId, relationship.targetId))!
      const spread = (ids.indexOf(relationship.id) - (ids.length - 1) / 2) * Math.min(12, 46 / ids.length)
      const marker = {
        type: MarkerType.ArrowClosed,
        color: isActive || relationship.id === selectedEdge ? accent : value && value !== noSliceValue ? value.color : '#545C66',
        width: 15,
        height: 15,
      }
      return {
        id: relationship.id,
        source: endpointIds.get(relationship.sourceId)!,
        target: endpointIds.get(relationship.targetId)!,
        sourceHandle,
        targetHandle,
        type: 'flow',
        animated: isActive,
        interactionWidth: 28,
        data: { label: relationship.name, protocol: relationship.protocol, active: isActive, dimmed,
          highlighted: Boolean(selected && (relationship.sourceId === selected || relationship.targetId === selected)),
          sourceId: endpointIds.get(relationship.sourceId), targetId: endpointIds.get(relationship.targetId),
          bend: bends.get(relationship.id), presentation: style, automatic, saveStyle, selectEdge,
          selected: relationship.id === selectedEdge, spread, geometryDisabled, slice: value },
        markerStart: relationship.direction === 'Bidirectional' ? marker : undefined,
        markerEnd: relationship.direction === 'Undirected' ? undefined : marker,
        className: dimmed ? 'is-dimmed' : '',
      }
    })

  return { nodes: [...(scopeNode ? [scopeNode] : []), ...blockNodes, ...nodes], edges, shifts, blockOrigins, blockFrames }
}

/**
 * Draws the boundary of the map's focus element: its own descendants stay inside,
 * people and external systems placed on the map stay outside.
 */
function buildScope(view: DiagramView, cards: ComponentFlowNode[], byId: ReadonlyMap<string, Component>): ScopeFlowNode | undefined {
  const scopeId = view.diagram.scopeId
  if (!scopeId) return undefined
  const scope = byId.get(scopeId)
  if (!scope) return undefined
  const inside = (component: Component) => {
    for (let id = component.parentId; id; id = byId.get(id)?.parentId ?? null) if (id === scopeId) return true
    return false
  }
  const members = cards.filter(card => inside(card.data.component))
  if (!members.length) return undefined
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const card of members) {
    left = Math.min(left, card.position.x)
    top = Math.min(top, card.position.y)
    right = Math.max(right, card.position.x + (card.width ?? NODE_WIDTH))
    bottom = Math.max(bottom, card.position.y + (card.height ?? NODE_HEIGHT))
  }
  const position = { x: left - SCOPE_INSET, y: top - SCOPE_HEADER - 12 }
  const width = right + SCOPE_INSET - position.x
  const height = bottom + SCOPE_INSET - position.y
  return {
    id: 'scope',
    type: 'scope',
    position,
    data: { name: scope.name, level: view.diagram.viewKind ? c4ViewLabel[view.diagram.viewKind] : '', count: members.length },
    ariaLabel: 'Граница карты: ' + scope.name,
    selectable: false,
    draggable: false,
    focusable: false,
    connectable: false,
    zIndex: 0,
    width,
    height,
    style: { width, height },
  }
}

/** Expanded containers grow in height. Push the cards below them down so the
 * revealed contents never cover a neighbouring component. */
function resolveShifts(view: DiagramView, inlineById: ReadonlyMap<string, { children: Component[]; more: number }>) {
  const shifts = new Map<string, number>()
  const ordered = [...view.placements].sort((a, b) => a.y - b.y || a.x - b.x)
  for (const placement of ordered) {
    const inline = inlineById.get(placement.componentId)
    if (!inline?.children.length) continue
    const extra = containerHeight(inline.children.length + Number(inline.more > 0)) - NODE_HEIGHT
    for (const other of ordered) {
      if (other.componentId === placement.componentId || other.y <= placement.y) continue
      shifts.set(other.componentId, (shifts.get(other.componentId) ?? 0) + extra)
    }
  }
  return shifts
}

/** Include the saved frame and expand it as needed around the displayed members. */
function buildBlocks(cards: ComponentFlowNode[], blocks: Block[], placements: NonNullable<DiagramView['blockPlacements']>,
  shifts: ReadonlyMap<string, number>, selected: string | null,
  onSelect?: (id: string) => void): { node: BlockFlowNode; frame: BlockFrame }[] {
  if (!blocks.length) return []
  const zones = new Map<string, {
    minX: number; minY: number; maxX: number; maxY: number; count: number
    baseTop: number; baseRight: number; baseBottom: number; shift: number
  }>()

  for (const card of cards) {
    const blockId = card.data.component.blockId
    if (!blockId) continue
    const { x, y } = card.position
    const width = card.width ?? NODE_WIDTH
    const height = card.height ?? NODE_HEIGHT
    const shift = shifts.get(card.id) ?? 0
    const baseY = y - shift
    const zone = zones.get(blockId)
    if (zone) {
      zone.minX = Math.min(zone.minX, x)
      zone.minY = Math.min(zone.minY, y)
      zone.maxX = Math.max(zone.maxX, x + width)
      zone.maxY = Math.max(zone.maxY, y + height)
      zone.count += 1
      zone.baseTop = Math.min(zone.baseTop, baseY)
      zone.baseRight = Math.max(zone.baseRight, x + NODE_WIDTH)
      zone.baseBottom = Math.max(zone.baseBottom, baseY + NODE_HEIGHT)
      zone.shift = Math.min(zone.shift, shift)
    } else {
      zones.set(blockId, {
        minX: x, minY: y, maxX: x + width, maxY: y + height, count: 1,
        baseTop: baseY, baseRight: x + NODE_WIDTH, baseBottom: baseY + NODE_HEIGHT, shift,
      })
    }
  }

  const startX = cards.reduce((left, card) => Math.min(left, card.position.x), 48)
  const startY = cards.reduce((bottom, card) => Math.max(bottom, card.position.y + (card.height ?? NODE_HEIGHT) + 56), 48)
  let emptyIndex = 0
  const saved = new Map(placements.map(({ blockId, x, y }) => [blockId, { x, y }]))
  return [...blocks].sort((a, b) => a.id.localeCompare(b.id)).map(block => {
    const zone = zones.get(block.id)
    const anchor = saved.get(block.id)
    const index = zone || anchor ? 0 : emptyIndex++
    const fallback = { x: startX + index % 4 * (NODE_WIDTH + 24), y: startY + Math.floor(index / 4) * 96 }
    const frameOrigin = zone ? {
      x: Math.min(anchor?.x ?? Infinity, zone.minX - BLOCK_INSET),
      y: Math.min(anchor?.y ?? Infinity, zone.baseTop - BLOCK_HEADER),
    } : anchor ?? fallback
    const position = zone ? {
      x: frameOrigin.x, y: Math.min(frameOrigin.y + zone.shift, zone.minY - BLOCK_HEADER),
    } : frameOrigin
    const width = zone ? zone.maxX - position.x + BLOCK_INSET : NODE_WIDTH
    const height = zone ? zone.maxY - position.y + BLOCK_INSET : 72
    const frame = {
      ...frameOrigin,
      width: zone ? zone.baseRight - frameOrigin.x + BLOCK_INSET : width,
      height: zone ? zone.baseBottom - frameOrigin.y + BLOCK_INSET : height,
    }
    const node: BlockFlowNode = {
      id: 'block:' + block.id,
      type: 'block',
      position,
      data: { block, count: zone?.count ?? 0, onSelect, minimum: { width, height } },
      dragHandle: '.block-zone',
      selectable: false,
      focusable: false,
      selected: selected === block.id,
      zIndex: 0,
      ariaLabel: block.name,
      width,
      height,
      style: { width, height },
    }
    return { node, frame }
  })
}
