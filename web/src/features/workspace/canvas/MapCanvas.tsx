import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { Button, Group, Menu, Select, Text, TextInput, Title, useComputedColorScheme } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import {
  Background, BackgroundVariant, getViewportForBounds, MiniMap, Panel, ReactFlow, useStore,
  type Edge, type NodeTypes, type EdgeTypes, type OnNodesChange, type ReactFlowInstance, type Viewport,
} from '@xyflow/react'
import type { Block, BlockFrame, Component, Diagram, DiagramView, Point, RelationshipProtocol, RelationshipStyle, Size } from '../../../shared/api/types'
import { Icon } from '../../../shared/ui/icons'
import { DeleteAction } from '../../../shared/access'
import { componentVisual } from '../../../shared/ui/componentMeta'
import { relationshipProtocols } from '../../../shared/ui/protocolMeta'
import { BlockNode } from './BlockNode'
import { ComponentNode } from './ComponentNode'
import { ContentNode } from './ContentNode'
import { ScopeNode } from './ScopeNode'
import { FlowEdge, type FlowEdgeData } from './FlowEdge'
import { createLabelLayout, LabelLayout } from './labelLayout'
import { BLOCK_HEADER, BLOCK_INSET, NODE_HEIGHT, NODE_WIDTH, canvasCardBounds, toGraph, type BlockFlowNode, type ComponentFlowNode, type ContentFlowNode, type ProtocolFilter, type ScopeFlowNode } from './graph'
import { resetEdgeSides } from './edgeSides'
import type { MapSlice } from './slice'
import { setHoveredEdge, setLinkedHover } from '../hoverLink'

const nodeTypes: NodeTypes = { component: ComponentNode, content: ContentNode, block: BlockNode, scope: ScopeNode }
type AnyFlowNode = ComponentFlowNode | ContentFlowNode | BlockFlowNode | ScopeFlowNode


const edgeTypes: EdgeTypes = { flow: FlowEdge }
const endpointId = (nodeId: string) => nodeId.startsWith('block:') ? nodeId.slice(6) : nodeId
const zoomLabels = {
  'controls.ariaLabel': 'Управление масштабом',
  'controls.zoomIn.ariaLabel': 'Приблизить',
  'controls.zoomOut.ariaLabel': 'Отдалить',
  'controls.fitView.ariaLabel': 'Показать всю карту',
  'minimap.ariaLabel': 'Мини-карта',
}

type CanvasInstance = ReactFlowInstance<AnyFlowNode, Edge<FlowEdgeData>>
export type CanvasControls = Pick<CanvasInstance, 'fitView' | 'getZoom' | 'zoomIn' | 'zoomOut'> & { startConnection: (source: string) => void }

function CanvasMiniMap({ inspectorOpen }: { inspectorOpen: boolean }) {
  const width = 120
  const height = 78
  const bottom = 58
  const widthOfCanvas = useStore(state => state.width)
  const inset = inspectorOpen ? Math.min(326, Math.max(276, widthOfCanvas * .2)) + 26 : 14
  const right = useStore(state => {
    if (state.width < 1280) return inset
    const [panX, panY, zoom] = state.transform
    const bottomEdge = state.height - bottom
    const row = canvasCardBounds(state)
      .filter(card => card.y * zoom + panY < bottomEdge + 10
        && (card.y + card.height) * zoom + panY > bottomEdge - height - 10)
      .map(card => ({ left: card.x * zoom + panX - 10, right: (card.x + card.width) * zoom + panX + 10 }))
      .sort((a, b) => b.right - a.right)
    let edge = state.width - inset
    for (const card of row) {
      if (edge > card.left && edge - width < card.right) edge = card.left
    }
    return edge - width >= 10 ? state.width - edge : inset
  })

  return <MiniMap<AnyFlowNode> position="bottom-right"
    style={{ width, height, marginBottom: bottom, marginRight: right }}
    pannable zoomable ariaLabel="Мини-карта"
    nodeColor={node => 'component' in node.data ? componentVisual(node.data.component).color : 'var(--fv-line)'}
    nodeStrokeColor="var(--fv-surface)" maskColor="color-mix(in srgb, var(--fv-bg) 45%, transparent)"
    maskStrokeColor="var(--fv-text-soft)" />
}

type Props = {
  view: DiagramView
  components: Component[]
  blocks: Block[]
  diagrams: Diagram[]
  selected: string | null
  activeStep: string | null
  readonly: boolean
  busy: boolean
  expanded: ReadonlySet<string>
  protocolFilter?: ProtocolFilter
  slice?: MapSlice
  showStatuses?: boolean
  technologyNames?: ReadonlyMap<string, string[]>
  initialViewport?: Viewport
  initialViewportManual?: boolean
  inspectorOpen: boolean
  sidebarOpen?: boolean
  onReady?: (instance: CanvasControls) => void
  onViewport?: (viewport: Viewport, manual: boolean) => void
  focusRequest?: { componentId?: string }
  toggleExpanded: (id: string) => void
  collapseAll: () => void
  select: (id: string) => void
  createEdge: (source: string, target: string, name: string, protocol: RelationshipProtocol) => Promise<boolean>
  position: (id: string, point: Point, frame?: BlockFrame) => Promise<boolean>
  moveBlock: (id: string, point: Point, delta: Point) => Promise<boolean>
  resizeBlock: (id: string, size: Size) => Promise<boolean>
  styleEdge: (id: string, style: RelationshipStyle) => Promise<boolean>
  selectEdge?: (id: string) => void
  selectedEdge?: string
  openMap: (id: string) => void
  openDetail?: (id: string) => void
  removeCard: (component: Component) => void
}

export function MapCanvas({ view, components, blocks, diagrams, selected, activeStep, readonly, busy, expanded, protocolFilter = 'All', focusRequest, slice, showStatuses, technologyNames, initialViewport, initialViewportManual, inspectorOpen, sidebarOpen, onViewport, onReady,
  toggleExpanded, collapseAll, select, createEdge, position, moveBlock, resizeBlock, styleEdge, selectEdge, selectedEdge, openMap, openDetail, removeCard }: Props) {
  const computed = useComputedColorScheme('light', { getInitialValueInEffect: false })
  const accent = computed === 'dark' ? '#2F5BD8' : '#1B3A9C'
  const [positions, setPositions] = useState<Record<string, Point>>({})
  const [sizePreview, setSizePreview] = useState<{ id: string; size: Size }>()
  const [pending, setPending] = useState<{ id: string; point: Point; origin?: Point }>()
  const [instance, setInstance] = useState<CanvasInstance>()
  const [labelLayout] = useState(createLabelLayout)
  const canvasRef = useRef<HTMLDivElement>(null)
  const initial = useRef(initialViewport)
  const manualViewport = useRef(initialViewportManual ?? false)
  const fitInput = useRef<{ count: number; request?: typeof focusRequest }>(undefined)
  const [showAllChildren, setShowAllChildren] = useState<ReadonlySet<string>>(new Set())
  const previousExpansion = useRef({ expanded, showAllChildren })
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)', false)
  const duration = reduceMotion ? 0 : 220
  const appliedFocus = useRef<typeof focusRequest>(undefined)
  const [linkSource, setLinkSource] = useState<string>()
  const [draft, setDraft] = useState<{ source: string; target: string; name: string; protocol: RelationshipProtocol }>()
  const [menu, setMenu] = useState<{ id: string; x: number; y: number; trigger?: HTMLElement }>()
  const canMove = !readonly && !busy && !pending
  const canLink = canMove && !draft
  const linking = canLink && linkSource !== undefined
  const geometryDisabled = !canMove || linking || Boolean(draft)
  const labelFor = (id: string) => blocks.find(block => block.id === id)?.name
    ?? components.find(component => component.id === id)?.name ?? id

  const showMore = useCallback((id: string) => setShowAllChildren(previous => new Set([...previous, id])), [])

  const chooseEndpoint = useCallback((id: string) => {
    if (!linking || !linkSource) { select(id); return }
    if (linkSource === id) return
    setLinkSource(undefined)
    setDraft({ source: linkSource, target: id, name: '', protocol: 'Other' })
  }, [linking, linkSource, select])

  const previewSize = useCallback((id: string, size: Size | null) => setSizePreview(size ? { id, size } : undefined), [])
  const saveSize = useCallback(async (id: string, size: Size) => {
    previewSize(id, size)
    try { await resizeBlock(id, size) }
    finally { previewSize(id, null) }
  }, [previewSize, resizeBlock])

  const graph = useMemo(() => toGraph({
    view, components, blocks, selected: linking ? linkSource ?? null : selected, activeStep, expanded, accent, positions,
    protocol: protocolFilter, slice, showStatuses, technologyNames,
    onToggle: toggleExpanded, showAllChildren, onShowMore: showMore, onSelectBlock: chooseEndpoint,
    openDetail: readonly ? id => {
      const map = diagrams.find(item => item.scopeId === id && item.viewKind !== 'SystemContext' && item.isPrimary !== false)
      if (map) openMap(map.id)
    } : openDetail,
    sizePreview, geometryDisabled, previewSize: readonly ? undefined : previewSize,
    saveSize: readonly ? undefined : saveSize, saveStyle: readonly ? undefined : styleEdge, selectEdge, selectedEdge,
  }), [view, components, blocks, selected, activeStep, expanded, accent, positions, toggleExpanded, showAllChildren, showMore, chooseEndpoint,
    linking, linkSource, sizePreview, geometryDisabled, readonly, previewSize, saveSize, styleEdge, selectEdge, selectedEdge, protocolFilter, slice, showStatuses, technologyNames, diagrams, openMap, openDetail])

  // Новая карта — новые относительные положения: запомненные стороны связей не переносим.
  useEffect(() => { resetEdgeSides() }, [])

  function hoverEdges(event: MouseEvent, edge: Edge) {
    // Маршрут может быть целиком перекрыт другими связями, включая их невидимые штрихи для клика,
    // поэтому берём верхнюю связь под курсором. Пишем в стор: граф не пересобирается.
    let id = edge.id
    for (const element of document.elementsFromPoint(event.clientX, event.clientY)) {
      const found = element.closest('.react-flow__edge')?.getAttribute('data-id')
      if (found && canvasRef.current?.contains(element)) { id = found; break }
    }
    setHoveredEdge(id)
  }

  const expandable = graph.nodes.flatMap(node => node.type === 'component' && node.data.childCount ? [node.id] : [])
  const menuNode = menu && graph.nodes.find((node): node is ComponentFlowNode | ContentFlowNode =>
    node.id === menu.id && (node.type === 'component' || node.type === 'content'))
  const menuDetail = menu && diagrams.find(diagram => diagram.scopeId === menu.id && diagram.viewKind !== 'SystemContext' && diagram.isPrimary !== false)
  function expandAll() {
    for (const id of expandable) if (!expanded.has(id)) toggleExpanded(id)
  }

  function centeredY(flow: CanvasInstance, zoom: number) {
    const canvas = canvasRef.current?.getBoundingClientRect()
    if (!canvas) return flow.getViewport().y
    const footer = canvasRef.current?.closest('.workspace')?.querySelector('.workspace-footer')?.getBoundingClientRect()
    const bottom = Math.min(canvas.bottom, footer?.top ?? canvas.bottom)
    const cards = flow.getNodes().filter(node => !node.hidden && node.type !== 'block' && node.type !== 'scope')
    if (!cards.length) return flow.getViewport().y
    const { y, height } = flow.getNodesBounds(cards)
    return (bottom - canvas.top) / 2 - (y + height / 2) * zoom
  }

  function centerVertically(flow: CanvasInstance) {
    if ((canvasRef.current?.clientWidth ?? 0) <= 760) return
    const viewport = flow.getViewport()
    void flow.setViewport({ ...viewport, y: centeredY(flow, viewport.zoom) })
  }

  useEffect(() => {
    const previous = previousExpansion.current
    previousExpansion.current = { expanded, showAllChildren }
    const changed = previous.expanded.size !== expanded.size || [...expanded].some(id => !previous.expanded.has(id))
      || previous.showAllChildren !== showAllChildren
    if (!instance || !changed || manualViewport.current) return
    const frame = requestAnimationFrame(() => centerVertically(instance))
    return () => cancelAnimationFrame(frame)
  }, [instance, expanded, showAllChildren])

  /** Viewport that fits the map into the area not covered by the inspector and the footer. */
  const fitViewport = useCallback((flow: CanvasInstance) => {
    const canvas = canvasRef.current?.getBoundingClientRect()
    if (!canvas) return undefined
    const stage = canvasRef.current?.closest('.stage')
    const inspector = stage?.matches(':not(.is-inspector-closed)') ? stage.querySelector('.inspector')?.getBoundingClientRect() : undefined
    const sidebar = stage?.matches(':not(.is-sidebar-closed)') ? stage.querySelector('.sidebar')?.getBoundingClientRect() : undefined
    const left = canvas.width > 760 && sidebar ? sidebar.right - canvas.left + 12 : 0
    const width = (canvas.width > 760 && inspector ? inspector.left - canvas.left : canvas.width) - left
    const height = inspector && canvas.width <= 760 ? inspector.top - canvas.top - 12 : canvas.height - 55
    const bounds = flow.getNodesBounds(flow.getNodes().filter(node => !node.hidden))
    if (width <= 0 || height <= 0 || !bounds.width || !bounds.height) return undefined
    // React Flow's fit calculation, using the unobstructed area rather than the full viewport.
    const viewport = getViewportForBounds(bounds, width, height, 0.12, 1, 0.12)
    return { ...viewport, x: viewport.x + left }
  }, [])

  const fitCanvas = useCallback((flow: CanvasInstance, duration = 0) => {
    const viewport = fitViewport(flow)
    if (!viewport) return Promise.resolve(false)
    return flow.setViewport(viewport, { duration, interpolate: 'linear' })
  }, [fitViewport])

  /** Вход на карту: камера подъезжает к масштабу вписывания, а не переключается рывком. */
  const settleCanvas = useCallback((flow: CanvasInstance) => {
    const target = fitViewport(flow)
    if (!target) return
    if (reduceMotion) { void flow.setViewport(target, { duration: 0 }); return }
    const from = { ...target, zoom: target.zoom * 0.86 }
    // Сначала ставим камеру чуть дальше, и только после применения подъезжаем к масштабу вписывания:
    // иначе два setViewport гоняются друг с другом и анимации не видно.
    void flow.setViewport(from, { duration: 0 })
      .then(applied => { if (applied) void flow.setViewport(target, { duration: 340, interpolate: 'linear' }) })
  }, [fitViewport, reduceMotion])

  useEffect(() => {
    if (!instance || !canvasRef.current) return
    if (!manualViewport.current) void fitCanvas(instance)
  }, [instance, inspectorOpen, sidebarOpen, fitCanvas])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!instance || !canvas) return
    let { width, height } = canvas.getBoundingClientRect()
    let timer: number | undefined
    const observer = new ResizeObserver(([entry]) => {
      const next = entry.target.getBoundingClientRect()
      if (next.width === width && next.height === height) return
      width = next.width
      height = next.height
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (!manualViewport.current) void fitCanvas(instance)
      }, 120)
    })
    observer.observe(canvas)
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
    }
  }, [instance, fitCanvas])

  useEffect(() => {
    if (!instance) return
    if (initial.current && !fitInput.current && !focusRequest) {
      fitInput.current = { count: view.placements.length, request: focusRequest }
      return
    }
    const timer = window.setTimeout(() => {
      if (initial.current && fitInput.current?.count === view.placements.length && fitInput.current.request === focusRequest) return
      fitInput.current = { count: view.placements.length, request: focusRequest }
      const requested = focusRequest && focusRequest !== appliedFocus.current
      const focusId = requested ? focusRequest.componentId : undefined
      appliedFocus.current = focusRequest
      if (focusId && instance.getNode(focusId)) {
        void instance.fitView({ nodes: [{ id: focusId }], padding: 0.25, maxZoom: 1.45, duration })
      } else if (!manualViewport.current) {
        settleCanvas(instance)
      }
    }, 80)
    return () => window.clearTimeout(timer)
  }, [instance, duration, blocks.length, view.placements.length, focusRequest, fitCanvas, settleCanvas])

  const onNodesChange: OnNodesChange = changes => {
    const selection = changes.find(change => change.type === 'select' && change.selected && change.id !== 'scope')
    if (!linking && selection?.type === 'select' && selection.id !== selected) select(endpointId(selection.id))
    const moves = changes.filter(change => change.type === 'position' && change.position)
    if (!busy && !readonly && !pending && moves.length) {
      setPositions(previous => {
        const updated = { ...previous }
        for (const move of moves) if (move.type === 'position' && move.position) updated[move.id] = move.position
        return updated
      })
    }
    const keyboardMove = moves.find(move => move.type === 'position' && move.dragging === undefined)
    if (!busy && !readonly && !pending && keyboardMove?.type === 'position' && keyboardMove.position)
      setPending({ id: keyboardMove.id, point: keyboardMove.position })
  }

  async function save(id: string, point: Point, origin?: Point) {
    if (origin) {
      const blockId = endpointId(id)
      const frame = graph.blockFrames.get(blockId)
      const delta = { x: point.x - origin.x, y: point.y - origin.y }
      const anchor = frame ? { x: frame.x + delta.x, y: frame.y + delta.y } : point
      setPending({ id, point, origin })
      if (await moveBlock(blockId, anchor, delta)) discard(id)
      return
    }

    const card = graph.nodes.find(node => node.id === id && node.type === 'component')
    const blockId = card?.type === 'component' ? card.data.component.blockId : undefined
    const frame = blockId ? graph.blockFrames.get(blockId) : undefined
    const extent = card?.extent
    // The final pointer position can extend past the position shown on the canvas.
    const clamped = Array.isArray(extent) ? {
      x: Math.max(extent[0][0], Math.min(point.x, extent[1][0] - (card?.width ?? NODE_WIDTH))),
      y: Math.max(extent[0][1], Math.min(point.y, extent[1][1] - (card?.height ?? NODE_HEIGHT))),
    } : point
    const target = { x: clamped.x, y: clamped.y - (graph.shifts.get(id) ?? 0) }
    if (frame) target.y = Math.max(target.y, frame.y + BLOCK_HEADER)
    const previous = view.placements.find(placement => placement.componentId === id)
    if (previous?.x === target.x && previous.y === target.y) {
      discard(id)
      return
    }

    const bounds = frame && {
      ...frame,
      width: Math.max(frame.width, target.x - frame.x + NODE_WIDTH + BLOCK_INSET),
      height: Math.max(frame.height, target.y - frame.y + NODE_HEIGHT + BLOCK_INSET),
    }
    setPending({ id, point: clamped })
    if (await position(id, target, bounds)) discard(id)
  }

  function discard(id: string) {
    setPending(undefined)
    setPositions(previous => {
      const updated = { ...previous }
      delete updated[id]
      return updated
    })
  }

  return <div ref={canvasRef} className={'canvas' + (linking ? ' is-linking' : '')}
    onWheelCapture={event => {
      if (event.target instanceof Element && event.target.closest('.react-flow__minimap')) manualViewport.current = true
    }}
    onPointerMoveCapture={event => {
      if (event.buttons && event.target instanceof Element && event.target.closest('.react-flow__minimap')) manualViewport.current = true
    }}
    onKeyDown={event => {
      if (event.key === 'Escape' && !busy) { setLinkSource(undefined); setDraft(undefined) }
      if ((event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) &&
        event.target instanceof HTMLElement && !linking && !draft) {
        const node = event.target.closest<HTMLElement>('.react-flow__node-component, .react-flow__node-content')
        if (node?.dataset.id) {
          event.preventDefault()
          const { left, bottom } = node.getBoundingClientRect()
          setMenu({ id: node.dataset.id, x: left, y: bottom, trigger: event.target })
        }
      }
      if (linking && event.key === 'Enter' && event.target instanceof HTMLElement
        && event.target.classList.contains('react-flow__node') && event.target.dataset.id) {
        chooseEndpoint(endpointId(event.target.dataset.id))
      }
    }}>
    <LabelLayout.Provider value={labelLayout}>
    <ReactFlow nodes={graph.nodes} edges={graph.edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
      minZoom={0.12} maxZoom={2.5} defaultViewport={initial.current}
      onMove={event => { if (event) manualViewport.current = true }}
      onMoveEnd={(_, viewport) => onViewport?.(viewport, manualViewport.current)}
      deleteKeyCode={null} colorMode={computed} proOptions={{ hideAttribution: true }}
      nodesDraggable={canMove && !linking && !draft} nodesConnectable={canLink && !linking}
      onNodesChange={onNodesChange}
      onEdgeMouseEnter={hoverEdges} onEdgeMouseMove={hoverEdges} onEdgeMouseLeave={() => setHoveredEdge(null)}
      onEdgeClick={(_, edge) => selectEdge?.(edge.id)} onNodeClick={(_, node) => { if (node.type !== 'scope') chooseEndpoint(endpointId(node.id)) }}
      onNodeMouseEnter={(_, node) => { if (node.type === 'component') setLinkedHover(node.id) }}
      onNodeMouseLeave={() => setLinkedHover(null)}
      onNodeDoubleClick={(_, node) => { if (!linking && node.type === 'component' && node.data.childCount) toggleExpanded(node.id) }}
      onNodeDragStop={(_, node) => {
        if (!canMove || linking || draft || node.type === 'scope') return
        if (node.type === 'component') void save(node.id, node.position)
        if (node.type === 'block') {
          const origin = graph.blockOrigins.get(node.id)
          if (origin && (origin.x !== node.position.x || origin.y !== node.position.y)) void save(node.id, node.position, origin)
        }
      }}
      onNodeContextMenu={(event, node) => {
        if (node.type === 'block' || node.type === 'scope' || linking || draft) return
        event.preventDefault()
        setMenu({ id: node.id, x: event.clientX, y: event.clientY })
      }}
      onMoveStart={event => { if (event) setMenu(undefined) }}
      isValidConnection={connection => connection.source !== connection.target}
      onConnect={connection => setDraft({ source: endpointId(connection.source), target: endpointId(connection.target), name: '', protocol: 'Other' })}
      onInit={value => {
        setInstance(value)
        onReady?.({
          getZoom: value.getZoom,
          startConnection: setLinkSource,
          zoomIn: options => { manualViewport.current = true; return value.zoomIn(options) },
          zoomOut: options => { manualViewport.current = true; return value.zoomOut(options) },
          fitView: options => {
            if (options?.nodes) return value.fitView(options)
            manualViewport.current = false
            return fitCanvas(value, options?.duration)
          },
        })
      }} ariaLabelConfig={zoomLabels}>
      <Background variant={BackgroundVariant.Dots} gap={22} size={1.6}
        color="var(--fv-grid)" />
      <CanvasMiniMap inspectorOpen={inspectorOpen} />
      {linking && <Panel position="top-left" className="canvas-hint">
        <button type="button" className="chip-button" onClick={() => setLinkSource(undefined)}>
          <Icon name="close" size={15} /> Отменить
        </button>
        <span role="status">Выберите получателя</span>
      </Panel>}
      {draft && <Panel position="top-center" className="canvas-link-panel">
        <form aria-label="Новая связь на карте" onSubmit={async event => {
          event.preventDefault()
          if (await createEdge(draft.source, draft.target, draft.name.trim(), draft.protocol)) setDraft(undefined)
        }}>
          <strong>{labelFor(draft.source)} → {labelFor(draft.target)}</strong>
          <TextInput autoFocus required size="xs" label="Название связи" maxLength={120} value={draft.name}
            onChange={event => setDraft({ ...draft, name: event.currentTarget.value })} />
          <Select size="xs" label="Протокол" data={relationshipProtocols} value={draft.protocol}
            onChange={value => value && setDraft({ ...draft, protocol: value as RelationshipProtocol })} allowDeselect={false} />
          <Group gap="xs">
            <Button size="compact-sm" type="submit" disabled={busy || !draft.name.trim()}>Создать связь</Button>
            <Button size="compact-sm" variant="subtle" disabled={busy} onClick={() => setDraft(undefined)}>Отмена</Button>
          </Group>
        </form>
      </Panel>}
      {expandable.length > 0 && <Panel position="top-right" className="canvas-tools">
        <button type="button" className="chip-button" onClick={expandAll}
          disabled={expandable.every(id => expanded.has(id))}>
          <Icon name="layers" size={14} /> Развернуть всё
        </button>
        <button type="button" className="chip-button" onClick={collapseAll} disabled={!expandable.some(id => expanded.has(id))}>
          <Icon name="chevron-down" size={14} /> Свернуть всё
        </button>
      </Panel>}
    </ReactFlow>
    </LabelLayout.Provider>
    {!graph.nodes.length && <div className="canvas-empty">
      <span className="canvas-empty-icon"><Icon name="map" size={25} /></span>
      <Title order={2}>На карте пока нет карточек</Title>
      <Text>{readonly ? 'На этой карте нет размещённых компонентов.' : 'Добавьте компонент или разместите существующий из дерева компонентов.'}</Text>
    </div>}
    {pending && !busy && <Group className="pending" gap="xs">
      <span className="pending-label">Позиция изменена</span>
      <Button size="compact-sm" onClick={() => void save(pending.id, pending.point, pending.origin)}>Сохранить позицию</Button>
      <Button size="compact-sm" variant="subtle" onClick={() => discard(pending.id)}>Отменить перемещение</Button>
    </Group>}
    {menu && menuNode && <Menu opened withinPortal position="bottom-start" offset={2}
      floatingStrategy="fixed" returnFocus={false} onChange={opened => {
        if (!opened) { menu.trigger?.focus({ preventScroll: true }); setMenu(undefined) }
      }}>
      <Menu.Target>
        <span className="canvas-menu-anchor" style={{ left: menu.x, top: menu.y }} aria-hidden="true" />
      </Menu.Target>
      <Menu.Dropdown aria-label={'Действия компонента: ' + menuNode.data.component.name}>
        <Menu.Label>{menuNode.data.component.name}</Menu.Label>
        <Menu.Item leftSection={<Icon name="info" />} onClick={() => select(menuNode.id)}>Открыть детали</Menu.Item>
        {menuNode.type === 'component' && menuNode.data.childCount > 0
          ? <Menu.Item leftSection={<Icon name={menuNode.data.expanded ? 'zoom-out' : 'zoom-in'} />} onClick={() => toggleExpanded(menuNode.id)}>
            {menuNode.data.expanded ? 'Свернуть состав' : 'Раскрыть состав'}
          </Menu.Item>
          : <Menu.Item leftSection={<Icon name="zoom-in" />} onClick={() => {
            void instance?.fitView({ nodes: [{ id: menuNode.id }], padding: 0.25, maxZoom: 1.6, duration })
          }}>Приблизить</Menu.Item>}
        {menuDetail && <Menu.Item leftSection={<Icon name="layers" />} onClick={() => openMap(menuDetail.id)}>
          Открыть карту состава
        </Menu.Item>}
        {!readonly && <>
          <Menu.Divider />
          <Menu.Item disabled={!canLink || graph.nodes.length < 2} leftSection={<Icon name="link" />}
            onClick={() => setLinkSource(menuNode.id)}>Соединить с…</Menu.Item>
          {menuNode.type === 'component' && <DeleteAction><Menu.Item disabled={!canMove} color="red" leftSection={<Icon name="trash" />}
            onClick={() => removeCard(menuNode.data.component)}>Снять с карты</Menu.Item></DeleteAction>}
        </>}
      </Menu.Dropdown>
    </Menu>}
  </div>
}
