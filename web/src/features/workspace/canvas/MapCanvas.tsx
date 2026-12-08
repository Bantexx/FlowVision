import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, Group, Menu, Select, Text, TextInput, Title, useComputedColorScheme } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import {
  Background, BackgroundVariant, Controls, MiniMap, Panel, ReactFlow,
  type NodeTypes, type EdgeTypes, type OnNodesChange, type ReactFlowInstance, type Viewport,
} from '@xyflow/react'
import type { Block, BlockFrame, Component, Diagram, DiagramView, Point, RelationshipProtocol, RelationshipStyle, Size } from '../../../shared/api/types'
import { Icon } from '../../../shared/ui/icons'
import { relationshipProtocols } from '../../../shared/ui/protocolMeta'
import { BlockNode } from './BlockNode'
import { ComponentNode } from './ComponentNode'
import { ContentNode } from './ContentNode'
import { FlowEdge } from './FlowEdge'
import { BLOCK_HEADER, BLOCK_INSET, NODE_HEIGHT, NODE_WIDTH, toGraph, type ProtocolFilter } from './graph'
import type { MapSlice } from './slice'

const nodeTypes: NodeTypes = { component: ComponentNode, content: ContentNode, block: BlockNode }
const edgeTypes: EdgeTypes = { flow: FlowEdge }
const endpointId = (nodeId: string) => nodeId.startsWith('block:') ? nodeId.slice(6) : nodeId
const zoomLabels = {
  'controls.ariaLabel': 'Управление масштабом',
  'controls.zoomIn.ariaLabel': 'Приблизить',
  'controls.zoomOut.ariaLabel': 'Отдалить',
  'controls.fitView.ariaLabel': 'Показать всю карту',
  'minimap.ariaLabel': 'Мини-карта',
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
  onViewport?: (viewport: Viewport) => void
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

export function MapCanvas({ view, components, blocks, diagrams, selected, activeStep, readonly, busy, expanded, protocolFilter = 'All', focusRequest, slice, showStatuses, technologyNames, initialViewport, onViewport,
  toggleExpanded, collapseAll, select, createEdge, position, moveBlock, resizeBlock, styleEdge, selectEdge, selectedEdge, openMap, openDetail, removeCard }: Props) {
  const computed = useComputedColorScheme('light', { getInitialValueInEffect: false })
  const accent = computed === 'dark' ? '#5b8cff' : '#1f5ee8'
  const compact = useMediaQuery('(max-width: 760px)', false)
  const [positions, setPositions] = useState<Record<string, Point>>({})
  const [sizePreview, setSizePreview] = useState<{ id: string; size: Size }>()
  const [pending, setPending] = useState<{ id: string; point: Point; origin?: Point }>()
  const [instance, setInstance] = useState<ReactFlowInstance>()
  const initial = useRef(initialViewport)
  const fitInput = useRef<{ count: number; request?: typeof focusRequest }>(undefined)
  const focus = useRef<string | undefined>(undefined)
  const appliedFocus = useRef<typeof focusRequest>(undefined)
  const [linkSource, setLinkSource] = useState<string | null>()
  const [draft, setDraft] = useState<{ source: string; target: string; name: string; protocol: RelationshipProtocol }>()
  const [menu, setMenu] = useState<{ id: string; x: number; y: number; trigger?: HTMLElement }>()
  const canMove = !readonly && !busy && !pending
  const canLink = canMove && !draft
  const linking = canLink && linkSource !== undefined
  const geometryDisabled = !canMove || linking || Boolean(draft)
  const labelFor = (id: string) => blocks.find(block => block.id === id)?.name
    ?? components.find(component => component.id === id)?.name ?? id

  const inspect = useCallback((id: string) => {
    focus.current = id
    toggleExpanded(id)
  }, [toggleExpanded])

  const chooseEndpoint = useCallback((id: string) => {
    if (!linking) { select(id); return }
    if (!linkSource) { setLinkSource(id); return }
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
    onToggle: inspect, onSelectBlock: chooseEndpoint,
    openDetail: readonly ? id => {
      const map = diagrams.find(item => item.scopeId === id && item.viewKind !== 'SystemContext' && item.isPrimary !== false)
      if (map) openMap(map.id)
    } : openDetail,
    sizePreview, geometryDisabled, previewSize: readonly ? undefined : previewSize,
    saveSize: readonly ? undefined : saveSize, saveStyle: readonly ? undefined : styleEdge, selectEdge, selectedEdge,
  }), [view, components, blocks, selected, activeStep, expanded, accent, positions, inspect, chooseEndpoint,
    linking, linkSource, sizePreview, geometryDisabled, readonly, previewSize, saveSize, styleEdge, selectEdge, selectedEdge, protocolFilter, slice, showStatuses, technologyNames, diagrams, openMap, openDetail])

  const expandable = graph.nodes.flatMap(node => node.type === 'component' && node.data.childCount ? [node.id] : [])
  const menuNode = menu && graph.nodes.find(node => node.id === menu.id && node.type !== 'block')
  const menuDetail = menu && diagrams.find(diagram => diagram.scopeId === menu.id && diagram.viewKind !== 'SystemContext' && diagram.isPrimary !== false)
  function expandAll() {
    for (const id of expandable) if (!expanded.has(id)) toggleExpanded(id)
  }

  useEffect(() => {
    if (!instance) return
    if (initial.current && !fitInput.current && !focusRequest) {
      fitInput.current = { count: view.placements.length, request: focusRequest }
      return
    }
    const timer = window.setTimeout(() => {
      if (initial.current && fitInput.current?.count === view.placements.length && fitInput.current.request === focusRequest && !focus.current) return
      fitInput.current = { count: view.placements.length, request: focusRequest }
      const requested = focusRequest && focusRequest !== appliedFocus.current
      const focusId = requested ? focusRequest.componentId : focus.current
      appliedFocus.current = focusRequest
      focus.current = undefined
      if (focusId && (requested ? instance.getNode(focusId) : expanded.has(focusId))) {
        void instance.fitView({ nodes: [{ id: focusId }], padding: 0.25, maxZoom: 1.45, duration: 220 })
      } else {
        void instance.fitView({ padding: compact ? 0.04 : 0.1, maxZoom: 1, minZoom: compact ? 0.62 : undefined, duration: 220 })
      }
    }, 80)
    return () => window.clearTimeout(timer)
  }, [compact, instance, expanded, blocks.length, view.placements.length, focusRequest])

  const onNodesChange: OnNodesChange = changes => {
    const selection = changes.find(change => change.type === 'select' && change.selected)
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

  return <div className={'canvas' + (linking ? ' is-linking' : '')}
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
    <ReactFlow nodes={graph.nodes} edges={graph.edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
      minZoom={0.12} maxZoom={2.5} fitView={!initial.current} defaultViewport={initial.current}
      onMoveEnd={(_, viewport) => onViewport?.(viewport)}
      fitViewOptions={{ maxZoom: 1, padding: compact ? 0.04 : 0.1, minZoom: compact ? 0.62 : undefined }}
      deleteKeyCode={null} colorMode={computed} proOptions={{ hideAttribution: true }}
      nodesDraggable={canMove && !linking && !draft} nodesConnectable={canLink && !linking}
      onNodesChange={onNodesChange}
      onEdgeClick={(_, edge) => selectEdge?.(edge.id)} onNodeClick={(_, node) => chooseEndpoint(endpointId(node.id))}
      onNodeDoubleClick={(_, node) => { if (!linking && node.type === 'component' && node.data.childCount) inspect(node.id) }}
      onNodeDragStop={(_, node) => {
        if (!canMove || linking || draft) return
        if (node.type === 'component') void save(node.id, node.position)
        if (node.type === 'block') {
          const origin = graph.blockOrigins.get(node.id)
          if (origin && (origin.x !== node.position.x || origin.y !== node.position.y)) void save(node.id, node.position, origin)
        }
      }}
      onNodeContextMenu={(event, node) => {
        if (node.type === 'block' || linking || draft) return
        event.preventDefault()
        setMenu({ id: node.id, x: event.clientX, y: event.clientY })
      }}
      onMoveStart={event => { if (event) setMenu(undefined) }}
      isValidConnection={connection => connection.source !== connection.target}
      onConnect={connection => setDraft({ source: endpointId(connection.source), target: endpointId(connection.target), name: '', protocol: 'Other' })}
      onInit={setInstance} ariaLabelConfig={zoomLabels}>
      <Background variant={BackgroundVariant.Dots} gap={24} size={1.3}
        color={computed === 'dark' ? '#2a3a52' : '#c4d1e1'} />
      <Controls showInteractive={false} position="bottom-left" />
      <MiniMap position="bottom-right" pannable zoomable ariaLabel="Мини-карта"
        nodeColor={node => node.type === 'block' ? 'rgba(91, 140, 255, .22)'
          : node.type === 'content' ? 'rgba(91, 140, 255, .45)' : 'rgba(91, 140, 255, .85)'}
        nodeStrokeColor={computed === 'dark' ? '#111b2b' : '#ffffff'}
        maskColor={computed === 'dark' ? 'rgba(10, 17, 30, .74)' : 'rgba(243, 246, 250, .8)'} />
      {!readonly && graph.nodes.length > 1 && <Panel position="top-left" className="canvas-hint">
        <button type="button" className="chip-button" disabled={!canLink}
          aria-pressed={linking} onClick={() => setLinkSource(linking ? undefined : null)}>
          <Icon name={linking ? 'close' : 'link'} size={15} /> {linking ? 'Отменить' : 'Соединить'}
        </button>
        {linking && <span role="status">{linkSource ? 'Выберите получателя' : 'Выберите источник'}</span>}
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
    {!graph.nodes.length && <div className="canvas-empty">
      <span className="canvas-empty-icon"><Icon name="map" size={25} /></span>
      <Title order={2}>На карте пока нет карточек</Title>
      <Text>{readonly ? 'Эта версия содержит пустую карту.' : 'Добавьте компонент или разместите существующий из дерева компонентов.'}</Text>
    </div>}
    {pending && !busy && <Group className="pending" gap="xs">
      <span className="pending-label">Позиция изменена</span>
      <Button size="compact-sm" onClick={() => void save(pending.id, pending.point, pending.origin)}>Сохранить позицию</Button>
      <Button size="compact-sm" variant="subtle" onClick={() => discard(pending.id)}>Отменить перемещение</Button>
    </Group>}
    {menu && menuNode && menuNode.type !== 'block' && <Menu opened withinPortal position="bottom-start" offset={2}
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
          ? <Menu.Item leftSection={<Icon name={menuNode.data.expanded ? 'zoom-out' : 'zoom-in'} />} onClick={() => inspect(menuNode.id)}>
            {menuNode.data.expanded ? 'Свернуть состав' : 'Раскрыть и приблизить состав'}
          </Menu.Item>
          : <Menu.Item leftSection={<Icon name="zoom-in" />} onClick={() => {
            void instance?.fitView({ nodes: [{ id: menuNode.id }], padding: 0.25, maxZoom: 1.6, duration: 220 })
          }}>Приблизить</Menu.Item>}
        {menuDetail && <Menu.Item leftSection={<Icon name="layers" />} onClick={() => openMap(menuDetail.id)}>
          Открыть карту состава
        </Menu.Item>}
        {!readonly && <>
          <Menu.Divider />
          <Menu.Item disabled={!canLink || graph.nodes.length < 2} leftSection={<Icon name="link" />}
            onClick={() => setLinkSource(menuNode.id)}>Соединить с…</Menu.Item>
          {menuNode.type === 'component' && <Menu.Item disabled={!canMove} color="red" leftSection={<Icon name="trash" />}
            onClick={() => removeCard(menuNode.data.component)}>Снять с карты</Menu.Item>}
        </>}
      </Menu.Dropdown>
    </Menu>}
    <div className="canvas-foot" aria-hidden="true">
      <span><i className="legend-dot" /> компонент</span>
      <span><Icon name="grid" size={10} /> блок</span>
      <span><i className="legend-dot is-link" /> связь</span>
    </div>
  </div>
}
