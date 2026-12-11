import { describe, expect, it } from 'vitest'
import type { Component, DiagramView } from '../../../shared/api/types'
import { toGraph } from './graph'

const base = (): DiagramView => ({
  diagram: { id: 'map', name: 'Overview', scopeId: null },
  revision: 1,
  components: [],
  placements: [],
  relationships: [],
  availableRelationships: [],
  flows: [],
  rootDiagramId: 'map',
})

describe('toGraph', () => {
  it('applies a slice without changing positions or the active relationship', () => {
    const components: Component[] = ['a', 'b'].map(id => ({
      id, name: id, description: '', parentId: null, kind: 'Service', status: 'Active', blockId: null,
    }))
    const view = {
      ...base(),
      placements: [{ componentId: 'a', x: 37, y: 18 }, { componentId: 'b', x: 300, y: 18 }],
      relationships: [{ id: 'call', sourceId: 'a', targetId: 'b', name: 'Call', protocol: 'Http' as const }],
    }
    const risk = { name: 'High', color: '#bb3344' }
    const graph = toGraph({ view, components, selected: null, activeStep: 'call', expanded: new Set(), onToggle: () => {},
      slice: { components: new Map([['a', risk]]), relationships: new Map([['call', risk]]) },
    })
    expect(graph.nodes[0]).toMatchObject({ position: { x: 37, y: 18 }, data: { slice: risk } })
    expect(graph.nodes[1].data).toMatchObject({ slice: { name: 'Без значения' } })
    expect(graph.edges[0]).toMatchObject({ id: 'call', animated: true, data: { active: true, slice: risk } })
  })

  it('shows blocks without placed components and draws relationships between them', () => {
    const blocks = [
      { id: 'payments', name: 'Payments', color: '#2f6bff' },
      { id: 'reports', name: 'Reports', color: '#2f6bff' },
    ]
    const view = { ...base(), relationships: [{ id: 'events', sourceId: 'payments', targetId: 'reports', name: 'Events', protocol: 'Other' as const }] }
    const graph = toGraph({ view, blocks, components: [], selected: null, activeStep: null, expanded: new Set(), onToggle: () => {} })

    expect(graph.nodes.map(node => node.id)).toEqual(['block:payments', 'block:reports'])
    expect(graph.edges).toMatchObject([{ id: 'events', source: 'block:payments', target: 'block:reports' }])
  })

  it('uses the saved map position for an empty block', () => {
    const block = { id: 'payments', name: 'Payments', color: '#2f6bff' }
    const view = { ...base(), blockPlacements: [{ blockId: block.id, x: -70, y: 325 }] }
    const graph = toGraph({ view, blocks: [block], components: [], selected: null, activeStep: null,
      expanded: new Set(), onToggle: () => {} })

    expect(graph.nodes[0].position).toEqual({ x: -70, y: 325 })
  })

  it('uses the saved block size and edge bend on this map', () => {
    const blocks = ['a', 'b'].map(id => ({ id, name: id, color: '#2f6bff' }))
    const view = { ...base(),
      blockSizes: [{ blockId: 'a', width: 460, height: 240 }],
      relationshipBends: [{ relationshipId: 'r', x: 60, y: -80 }],
      relationships: [{ id: 'r', sourceId: 'a', targetId: 'b', name: 'Call', protocol: 'Other' as const }],
    }
    const graph = toGraph({ view, blocks, components: [], selected: null,
      activeStep: null, expanded: new Set(), onToggle: () => {} })

    expect(graph.nodes[0]).toMatchObject({ width: 460, height: 240 })
    expect(graph.edges[0].data).toMatchObject({ bend: { x: 60, y: -80 } })
  })

  it('keeps placement positions and highlights exactly the endpoints of an active step', () => {
    const components: Component[] = ['source', 'target', 'other'].map(id => ({ id, name: id, description: '', parentId: null, kind: 'Service' as const, status: 'Active' as const, blockId: null }))
    const view = {
      ...base(),
      components,
      placements: [{ componentId: 'source', x: 37, y: 18 }, { componentId: 'target', x: 60, y: 30 }, { componentId: 'other', x: 0, y: 0 }],
      relationships: [{ id: 'request', sourceId: 'source', targetId: 'target', name: 'Request', protocol: 'Other' as const }],
    }
    const graph = toGraph({ view, components, selected: null, activeStep: 'request', expanded: new Set(), onToggle: () => {} })

    expect(graph.nodes[0].position).toEqual({ x: 37, y: 18 })
    expect(graph.nodes.filter(node => node.className?.includes('highlight')).map(node => node.id)).toEqual(['source', 'target'])
    expect(graph.edges[0]).toMatchObject({ source: 'source', target: 'target', animated: true })
  })

  it('reveals the contents of an expanded component as nested nodes without leaving the map', () => {
    const components: Component[] = [
      { id: 'payment', name: 'Payment', description: '', parentId: null, kind: 'Service', status: 'Active', blockId: null },
      { id: 'receive', name: 'Receive', description: '', parentId: 'payment', kind: 'Service', status: 'Active', blockId: null },
      { id: 'verify', name: 'Verify', description: '', parentId: 'payment', kind: 'Service', status: 'Active', blockId: null },
      { id: 'placed', name: 'Already on map', description: '', parentId: 'payment', kind: 'Service', status: 'Active', blockId: null },
    ]
    const view = {
      ...base(),
      components,
      placements: [{ componentId: 'payment', x: 10, y: 20 }, { componentId: 'placed', x: 400, y: 20 }],
    }
    const collapsed = toGraph({ view, components, selected: null, activeStep: null, expanded: new Set(), onToggle: () => {} })
    expect(collapsed.nodes.map(node => node.id)).toEqual(['payment', 'placed'])
    expect(collapsed.nodes[0].data).toMatchObject({ childCount: 2, totalChildren: 3 })

    const graph = toGraph({ view, components, selected: null, activeStep: null, expanded: new Set(['payment']), onToggle: () => {} })
    const parent = graph.nodes.find(node => node.id === 'payment')
    const nested = graph.nodes.filter(node => node.parentId === 'payment')
    expect(parent?.data).toMatchObject({ expanded: true, childCount: 2 })
    expect(nested.map(node => node.id)).toEqual(['receive', 'verify'])
    expect(nested[0].extent).toBe('parent')
    expect(graph.nodes.some(node => node.id === 'placed' && node.parentId)).toBe(false)
  })

  it('dims unrelated components when a selection narrows the context', () => {
    const components: Component[] = [
      { id: 'a', name: 'A', description: '', parentId: null, kind: 'Service', status: 'Active', blockId: null },
      { id: 'b', name: 'B', description: '', parentId: null, kind: 'Service', status: 'Active', blockId: null },
      { id: 'c', name: 'C', description: '', parentId: null, kind: 'Service', status: 'Active', blockId: null },
    ]
    const view = {
      ...base(),
      components,
      placements: components.map((component, index) => ({ componentId: component.id, x: index * 10, y: 0 })),
      relationships: [{ id: 'r', sourceId: 'a', targetId: 'b', name: 'Call', protocol: 'Other' as const }],
    }
    const graph = toGraph({ view, components, selected: 'a', activeStep: null, expanded: new Set(), onToggle: () => {} })
    expect(graph.nodes.find(node => node.id === 'a')?.className).not.toContain('is-dimmed')
    expect(graph.nodes.find(node => node.id === 'b')?.className).not.toContain('is-dimmed')
    expect(graph.nodes.find(node => node.id === 'c')?.className).toContain('is-dimmed')
    expect(graph.edges[0].className).toBe('')

    const isolated = toGraph({ view, components, selected: 'c', activeStep: null, expanded: new Set(), onToggle: () => {} })
    expect(isolated.edges[0].className).toBe('is-dimmed')
  })

  it('draws logical block zones around their placed components', () => {
    const components: Component[] = [
      { id: 'a', name: 'A', description: '', parentId: null, kind: 'Service', status: 'Active', blockId: 'block-1' },
      { id: 'b', name: 'B', description: '', parentId: null, kind: 'Storage', status: 'Active', blockId: null },
    ]
    const view = {
      ...base(),
      components,
      placements: [{ componentId: 'a', x: 100, y: 100 }, { componentId: 'b', x: 400, y: 100 }],
    }
    const graph = toGraph({
      view, components,
      blocks: [{ id: 'block-1', name: 'Payments', color: '#2f6bff' }],
      selected: null, activeStep: null, expanded: new Set(), onToggle: () => {},
    })
    const zone = graph.nodes.find(node => node.id === 'block:block-1')
    expect(zone?.type).toBe('block')
    expect(zone?.data).toMatchObject({ count: 1 })
    expect(zone?.position).toEqual({ x: 82, y: 66 })
    expect(zone?.style?.width).toBe(236 + 36)
  })

  it('keeps the block fixed while a member moves and after its new position is loaded', () => {
    const component: Component = { id: 'a', name: 'A', description: '', parentId: null, kind: 'Service', status: 'Active', blockId: 'zone' }
    const blocks = [{ id: 'zone', name: 'Zone', color: '#2f6bff' }]
    const view = { ...base(), placements: [{ componentId: 'a', x: 100, y: 100 }],
      blockSizes: [{ blockId: 'zone', width: 550, height: 300 }] }
    const options = { blocks, components: [component], selected: null, activeStep: null, expanded: new Set<string>(), onToggle: () => {} }
    const moved = { x: 180, y: 150 }
    const dragging = toGraph({ ...options, view, positions: { a: moved } })

    expect(dragging.nodes[0]).toMatchObject({ position: { x: 82, y: 66 }, width: 550, height: 300 })
    expect(dragging.nodes[1]).toMatchObject({ position: moved, extent: [[100, 100], [614, 348]] })
    const reloaded = toGraph({ ...options, view: { ...view,
      blockPlacements: [{ blockId: 'zone', x: 82, y: 66 }], placements: [{ componentId: 'a', ...moved }] } })
    expect(reloaded.nodes[0]).toMatchObject({ position: { x: 82, y: 66 }, width: 550, height: 300 })
  })

  it('renders links between children of an expanded component with their labels', () => {
    const components: Component[] = [
      { id: 'service', name: 'Payment', description: '', parentId: null, kind: 'Service', status: 'Active', blockId: null },
      { id: 'receive', name: 'Receive', description: '', parentId: 'service', kind: 'Module', status: 'Active', blockId: null },
      { id: 'verify', name: 'Verify', description: '', parentId: 'service', kind: 'Module', status: 'Active', blockId: null },
    ]
    const view = {
      ...base(),
      components,
      placements: [{ componentId: 'service', x: 40, y: 40 }],
      relationships: [{ id: 'check', sourceId: 'receive', targetId: 'verify', name: 'check', protocol: 'Other' as const }],
    }
    const graph = toGraph({ view, components, selected: null, activeStep: null, expanded: new Set(['service']), onToggle: () => {} })
    expect(graph.nodes.some(node => node.id === 'receive' && node.parentId === 'service')).toBe(true)
    expect(graph.edges).toHaveLength(1)
    expect(graph.edges[0]).toMatchObject({ source: 'receive', target: 'verify', data: { label: 'check' } })
  })

  it('marks HTTP and gRPC calls on edges and filters the map by protocol', () => {
    const blocks = ['a', 'b', 'c'].map(id => ({ id, name: id, color: '#2f6bff' }))
    const view = { ...base(),
      relationships: [
        { id: 'http', sourceId: 'a', targetId: 'b', name: 'GET /knowledge-bases', protocol: 'Http' as const },
        { id: 'grpc', sourceId: 'b', targetId: 'c', name: 'Search', protocol: 'Grpc' as const },
        { id: 'data', sourceId: 'c', targetId: 'a', name: 'S3', protocol: 'Other' as const },
      ],
    }
    const options = { view, blocks, components: [], selected: null, activeStep: null, expanded: new Set<string>(), onToggle: () => {} }

    expect(toGraph(options).edges.map(edge => edge.data?.protocol)).toEqual(['Http', 'Grpc', 'Other'])
    const calls = toGraph({ ...options, protocol: 'Grpc' })
    expect(calls.edges.map(edge => edge.id)).toEqual(['grpc'])
    expect(calls.edges[0].data).toMatchObject({ label: 'Search', protocol: 'Grpc' })
  })

  it('frames the focus element so its own cards stay inside the boundary', () => {
    const components: Component[] = [
      { id: 'crag', name: 'CRAG', description: '', parentId: null, kind: 'Service', status: 'Active', blockId: null, c4Type: 'System' },
      { id: 'api', name: 'Backend API', description: '', parentId: 'crag', kind: 'Service', status: 'Active', blockId: null, c4Type: 'Application' },
      { id: 'keycloak', name: 'Keycloak', description: '', parentId: null, kind: 'Service', status: 'Active', blockId: null, c4Type: 'System' },
    ]
    const view: DiagramView = {
      ...base(),
      diagram: { id: 'containers', name: 'Контейнеры', scopeId: 'crag', viewKind: 'Containers' },
      // Сервер отдаёт в карте только размещённые карточки; фокус приходит из полного дерева проекта.
      components: components.filter(component => component.id !== 'crag'),
      placements: [{ componentId: 'api', x: 100, y: 200 }, { componentId: 'keycloak', x: 600, y: 200 }],
    }
    const graph = toGraph({ view, components, selected: null, activeStep: null, expanded: new Set(), onToggle: () => {} })
    const frame = graph.nodes[0]
    expect(frame).toMatchObject({
      id: 'scope', type: 'scope', selectable: false, focusable: false,
      position: { x: 76, y: 152 },
      width: 284, height: 176,
      data: { name: 'CRAG', level: 'Контейнеры системы · L2', count: 1 },
    })
  })

  it('draws no boundary on a map without a focus element', () => {
    const view = { ...base(), placements: [{ componentId: 'a', x: 0, y: 0 }] }
    const graph = toGraph({ view, components: [], selected: null, activeStep: null, expanded: new Set(), onToggle: () => {} })
    expect(graph.nodes.some(node => node.type === 'scope')).toBe(false)
  })
})
